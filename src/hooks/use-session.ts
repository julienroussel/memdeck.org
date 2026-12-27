import { notifications } from "@mantine/notifications";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { eventBus } from "../services/event-bus";
import type { DistanceConvention, DistanceMode } from "../types/distance";
import type { FlashcardMode } from "../types/flashcard";
import type {
  ActiveSession,
  ActiveSessionBase,
  AnswerOutcome,
  SessionConfig,
  SessionPhase,
  SessionSummary,
} from "../types/session";
import type { SpotCheckMode } from "../types/spot-check";
import type { StackLimits } from "../types/stack-limits";
import type { DeckPosition, StackKey } from "../types/stacks";
import { reportSessionPersistenceFailed } from "../utils/localstorage-telemetry";
import {
  clearLastSaveFailedBreadcrumb,
  clearLastSaveFailedBreadcrumbForSession,
  hasLastSaveFailedNotificationBeenShown,
  markLastSaveFailedNotificationShown,
  readLastSaveFailedBreadcrumb,
} from "../utils/session-breadcrumbs";
import type {
  FinalizeFailureReason,
  SessionCheckpoint,
} from "../utils/session-persistence";
import {
  checkpointSession,
  finalizeSession,
} from "../utils/session-persistence";
import {
  applyAnswerOutcome,
  deriveActiveSession,
  meetsMinimumSaveThreshold,
} from "../utils/session-phase";
import {
  isUnrecoverableSaveFailure,
  reportDroppedSessionSaveFailure,
} from "../utils/session-save-failure";
import type { SessionScope } from "../utils/session-scope";
import { getScopeSize, hasScope, withScope } from "../utils/session-scope";
import { useSessionAutoSave } from "./use-session-auto-save";
import { useSessionRecording } from "./use-session-recording";

export type { SessionPhase } from "../types/session";

interface UseSessionOptionsBase {
  autoStart?: boolean;
  stackKey: StackKey;
  timed?: boolean;
}

interface RangeOption {
  focusPositions?: undefined;
  stackLimits?: StackLimits;
}

type UseSessionOptions =
  // Flashcard takes the stack range or, while one is set, its focus list.
  | (UseSessionOptionsBase & {
      mode: "flashcard";
      flashcardMode?: FlashcardMode;
    } & (
        | RangeOption
        | { focusPositions: readonly DeckPosition[]; stackLimits?: undefined }
      ))
  | (UseSessionOptionsBase & RangeOption & { mode: "acaan" })
  | (UseSessionOptionsBase &
      RangeOption & {
        mode: "spotcheck";
        spotCheckMode?: SpotCheckMode;
      })
  | (UseSessionOptionsBase &
      RangeOption & {
        mode: "distance";
        distanceMode?: DistanceMode;
        distanceConvention?: DistanceConvention;
      });

const toScope = (
  focusPositions: readonly DeckPosition[] | undefined,
  stackLimits: StackLimits | undefined
): SessionScope =>
  focusPositions?.length ? { focusPositions } : { stackLimits };

interface UseSessionResult {
  activeSession: ActiveSession | null;
  dismissSummary: () => void;
  handleAnswer: (outcome: AnswerOutcome) => void;
  startNewSession: () => void;
  startSession: (config: SessionConfig) => void;
  status: SessionPhase;
  stopSession: () => void;
}

export type TryFinalizeSessionResult =
  | { status: "finalized"; summary: SessionSummary }
  | { status: "duplicate" }
  | { status: "write-failed"; reason: FinalizeFailureReason };

/**
 * What a failed save does to the session. A session of the previous stack
 * ends, or it would take the answers given on the new one.
 */
export type OnSaveFailure = "stay-active" | "end";

interface PendingFinalization {
  onFailure: OnSaveFailure;
  session: ActiveSession;
}

export type TrySaveCheckpointResult =
  | { status: "saved" }
  | { status: "duplicate" }
  | { status: "write-failed"; reason: FinalizeFailureReason };

export const useSession = (options: UseSessionOptions): UseSessionResult => {
  const { t } = useTranslation();
  // `t` changes on a language switch, which must not re-run the flush effect
  // or the breadcrumb check, so it stays out of their deps.
  //
  // Every latest-value ref here is synced in a layout effect, not during
  // render: a discarded render must not leak into handlers or the unmount
  // cleanup, and layout effects run before every passive effect in the tree.
  const tRef = useRef(t);
  useLayoutEffect(() => {
    tRef.current = t;
  }, [t]);
  const { mode, stackKey, autoStart = false, timed = false } = options;
  const { stackLimits, focusPositions } = options;
  const scopeRef = useRef(toScope(focusPositions, stackLimits));
  const stackKeyRef = useRef(stackKey);
  useLayoutEffect(() => {
    scopeRef.current = toScope(focusPositions, stackLimits);
    stackKeyRef.current = stackKey;
  }, [focusPositions, stackLimits, stackKey]);
  const flashcardMode =
    options.mode === "flashcard" ? options.flashcardMode : undefined;
  const spotCheckMode =
    options.mode === "spotcheck" ? options.spotCheckMode : undefined;
  const distanceMode =
    options.mode === "distance" ? options.distanceMode : undefined;
  const distanceConvention =
    options.mode === "distance" ? options.distanceConvention : undefined;
  const [status, setStatus] = useState<SessionPhase>({ phase: "idle" });
  const statusRef = useRef(status);
  useLayoutEffect(() => {
    statusRef.current = status;
  }, [status]);

  const pendingFinalizationRef = useRef<PendingFinalization | null>(null);
  const finalizedIdsRef = useRef<Set<string>>(new Set());
  // Later saves of the id pass its last checkpoint on, so the session stays
  // one record, counted once. Replaced only on success: the next delta covers
  // a failed save's gap.
  const checkpointsRef = useRef<Map<string, SessionCheckpoint>>(new Map());
  // So a status change after the target is reached (a scope re-render) does
  // not request the same finalization again.
  const requestedFinalizationIdsRef = useRef<Set<string>>(new Set());

  // Bumped after a ref-only queueing, so the flush effect runs.
  const [flushTick, setFlushTick] = useState(0);
  const triggerFlush = useCallback(() => {
    setFlushTick((n) => n + 1);
  }, []);

  // The id is recorded only on a successful write, so a failed save can be
  // retried (Stop again after clearing storage).
  const tryFinalizeSession = useCallback(
    (session: ActiveSession): TryFinalizeSessionResult => {
      if (finalizedIdsRef.current.has(session.id)) {
        return { status: "duplicate" };
      }
      const result = finalizeSession(
        session,
        checkpointsRef.current.get(session.id)
      );
      if (!result.ok) {
        return { reason: result.reason, status: "write-failed" };
      }
      finalizedIdsRef.current.add(session.id);
      checkpointsRef.current.delete(session.id);
      return { status: "finalized", summary: result.summary };
    },
    []
  );

  const trySaveCheckpoint = useCallback(
    (session: ActiveSession): TrySaveCheckpointResult => {
      if (finalizedIdsRef.current.has(session.id)) {
        return { status: "duplicate" };
      }
      const result = checkpointSession(
        session,
        checkpointsRef.current.get(session.id)
      );
      if (!result.ok) {
        return { reason: result.reason, status: "write-failed" };
      }
      checkpointsRef.current.set(session.id, result.checkpoint);
      return { status: "saved" };
    },
    []
  );

  // Snapshots the scope at queue time, so no caller depends on effect order;
  // a session of another stack keeps its own.
  const requestFinalization = useCallback(
    (session: ActiveSession, onFailure: OnSaveFailure) => {
      pendingFinalizationRef.current = {
        onFailure,
        session: withScope(session, stackKeyRef.current, scopeRef.current),
      };
      triggerFlush();
    },
    [triggerFlush]
  );

  // Re-snapshots a mid-session range or focus-list change, so the record
  // describes the scope in effect when it ends. Must run before the flush
  // effect, which persists the queued session this patches. A stack switch
  // keeps the old scope (see `hasScope`).
  useEffect(() => {
    if (statusRef.current.phase !== "active") {
      return;
    }
    const scope = toScope(focusPositions, stackLimits);
    if (hasScope(statusRef.current.session, stackKey, scope)) {
      return;
    }
    const pending = pendingFinalizationRef.current;
    if (pending !== null) {
      pendingFinalizationRef.current = {
        ...pending,
        session: withScope(pending.session, stackKey, scope),
      };
    }
    setStatus((prev) => {
      if (prev.phase !== "active") {
        return prev;
      }
      return {
        phase: "active",
        session: withScope(prev.session, stackKey, scope),
      };
    });
  }, [focusPositions, stackLimits, stackKey]);

  useEffect(() => {
    // Reading `flushTick` satisfies the deps lint; tick 0 has nothing queued.
    if (flushTick === 0) {
      return;
    }
    const pending = pendingFinalizationRef.current;
    if (pending === null) {
      return;
    }
    pendingFinalizationRef.current = null;
    const { session } = pending;
    if (finalizedIdsRef.current.has(session.id)) {
      return;
    }
    const result = finalizeSession(
      session,
      checkpointsRef.current.get(session.id)
    );
    if (result.ok) {
      finalizedIdsRef.current.add(session.id);
      checkpointsRef.current.delete(session.id);
      setStatus({ phase: "summary", summary: result.summary });
      return;
    }
    // Every reason is reported to GA.
    //  - corrupt / corrupt-prior-state: a retry cannot help, so mark the id
    //    finalized and go idle; left active, every later Stop is a silent no-op.
    //  - serialize-failed / write-failed: stay active so Stop can be retried
    //    after clearing space, unless `onFailure` is "end".
    // The toast reports the loss, so this session's hide breadcrumb goes, or
    // the next mount would report it again.
    const isUnrecoverable = isUnrecoverableSaveFailure(result.reason);
    if (isUnrecoverable || pending.onFailure === "end") {
      finalizedIdsRef.current.add(session.id);
      reportDroppedSessionSaveFailure(
        result.reason,
        session.id,
        "useSession:flush",
        tRef.current
      );
      setStatus({ phase: "idle" });
      return;
    }
    reportSessionPersistenceFailed(result.reason, "useSession:flush");
    clearLastSaveFailedBreadcrumbForSession(session.id);
    notifications.show({
      color: "red",
      message: tRef.current("errors.sessionSaveFailed.message"),
      title: tRef.current("errors.sessionSaveFailed.title"),
    });
  }, [flushTick]);

  // The ref stops re-render re-fires within a mount; the sessionStorage
  // sentinel keyed on `failedAt` covers later mounts in the tab when the clear
  // cannot persist and the breadcrumb pins (#629).
  const lastSaveBreadcrumbCheckedRef = useRef(false);
  useEffect(() => {
    if (lastSaveBreadcrumbCheckedRef.current) {
      return;
    }
    lastSaveBreadcrumbCheckedRef.current = true;
    const breadcrumb = readLastSaveFailedBreadcrumb();
    if (breadcrumb === null) {
      return;
    }
    // Before the clear: with a stuck breadcrumb, every reload would retry the
    // failing clear and track an error.
    if (hasLastSaveFailedNotificationBeenShown(breadcrumb.failedAt)) {
      return;
    }
    clearLastSaveFailedBreadcrumb();
    // Before show, so a throwing show cannot re-fire on the next mount.
    markLastSaveFailedNotificationShown(breadcrumb.failedAt);
    notifications.show({
      color: "yellow",
      message: tRef.current("errors.lastSaveFailed.message"),
      title: tRef.current("errors.lastSaveFailed.title"),
    });
  }, []);

  const startSession = useCallback(
    (config: SessionConfig) => {
      // The previous session is dropped either way, so a failed save is
      // reported here. A finalization already queued for it is this same save:
      // drop it, or the flush effect would save it again once the ids clear.
      const prior =
        pendingFinalizationRef.current?.session ??
        deriveActiveSession(statusRef.current);
      pendingFinalizationRef.current = null;
      if (prior !== null && meetsMinimumSaveThreshold(prior)) {
        const result = tryFinalizeSession(prior);
        if (result.status === "write-failed") {
          reportDroppedSessionSaveFailure(
            result.reason,
            prior.id,
            "useSession:startSession",
            tRef.current
          );
        }
      }

      finalizedIdsRef.current.clear();
      checkpointsRef.current.clear();
      requestedFinalizationIdsRef.current.clear();

      const baseSession: ActiveSessionBase = {
        bestStreak: 0,
        config,
        currentStreak: 0,
        fails: 0,
        id: crypto.randomUUID(),
        questionsCompleted: 0,
        stackKey,
        stackLimits: scopeRef.current.stackLimits,
        startedAt: new Date().toISOString(),
        successes: 0,
        timed,
      };

      let session: ActiveSession;
      switch (mode) {
        case "flashcard":
          session = {
            ...baseSession,
            flashcardMode: flashcardMode ?? "bothmodes",
            focusPositions: scopeRef.current.focusPositions,
            mode: "flashcard",
          };
          break;
        case "spotcheck":
          session = {
            ...baseSession,
            mode: "spotcheck",
            spotCheckMode: spotCheckMode ?? "missing",
          };
          break;
        case "distance":
          session = {
            ...baseSession,
            distanceConvention: distanceConvention ?? "cyclic",
            distanceMode: distanceMode ?? "both",
            mode: "distance",
          };
          break;
        case "acaan":
          session = { ...baseSession, mode: "acaan" };
          break;
        default: {
          const _exhaustive: never = mode;
          throw new Error(`Unknown training mode: ${_exhaustive}`);
        }
      }
      setStatus({ phase: "active", session });
      eventBus.emit.SESSION_STARTED({
        config,
        focused: scopeRef.current.focusPositions !== undefined,
        mode,
        rangeSize: getScopeSize(scopeRef.current),
      });
    },
    [
      mode,
      stackKey,
      flashcardMode,
      spotCheckMode,
      distanceMode,
      distanceConvention,
      timed,
      tryFinalizeSession,
    ]
  );

  const { recordCorrect, recordIncorrect, recordQuestionAdvanced } =
    useSessionRecording({
      setStatus,
    });

  // Driven by the committed status, so the increments queued in the same
  // handler as recordQuestionAdvanced are in the saved record.
  useEffect(() => {
    if (status.phase !== "active") {
      return;
    }
    const { session } = status;
    if (session.config.type !== "structured") {
      return;
    }
    if (session.questionsCompleted < session.config.totalQuestions) {
      return;
    }
    if (requestedFinalizationIdsRef.current.has(session.id)) {
      return;
    }
    requestedFinalizationIdsRef.current.add(session.id);
    requestFinalization(session, "stay-active");
  }, [status, requestFinalization]);

  const handleAnswer = useCallback(
    (outcome: AnswerOutcome) => {
      if (statusRef.current.phase !== "active") {
        return;
      }
      applyAnswerOutcome(outcome, {
        recordCorrect,
        recordIncorrect,
        recordQuestionAdvanced,
      });
    },
    [recordCorrect, recordIncorrect, recordQuestionAdvanced]
  );

  const stopSession = useCallback(() => {
    const { current } = statusRef;
    if (current.phase !== "active") {
      return;
    }
    if (!meetsMinimumSaveThreshold(current.session)) {
      setStatus({ phase: "idle" });
      return;
    }
    requestFinalization(current.session, "stay-active");
  }, [requestFinalization]);

  // "Reset everything" is emptying storage: end the session unsaved, as any
  // later save of it would write it back.
  const discardSession = useCallback(() => {
    const session =
      pendingFinalizationRef.current?.session ??
      deriveActiveSession(statusRef.current);
    pendingFinalizationRef.current = null;
    if (session !== null) {
      finalizedIdsRef.current.add(session.id);
      checkpointsRef.current.delete(session.id);
    }
    setStatus({ phase: "idle" });
  }, []);

  const dismissSummary = useCallback(() => {
    setStatus({ phase: "idle" });
  }, []);

  const startNewSession = useCallback(() => {
    const config: SessionConfig =
      statusRef.current.phase === "summary"
        ? statusRef.current.summary.record.config
        : { type: "open" };
    dismissSummary();
    startSession(config);
  }, [dismissSummary, startSession]);

  // Starts on the first mount, or when autoStart flips to true: callers pass
  // `!deepLinkPending`, so that is a deep-link consumed on a mounted page (the
  // post-session "Try it", #698). Stop and a summary dismiss leave autoStart
  // unchanged, so they never restart a session.
  const initialMountRef = useRef(true);
  const prevAutoStartRef = useRef(autoStart);
  useEffect(() => {
    const justArmed = autoStart && !prevAutoStartRef.current;
    prevAutoStartRef.current = autoStart;
    const isInitialMount = initialMountRef.current;
    initialMountRef.current = false;
    if (autoStart && status.phase === "idle" && (isInitialMount || justArmed)) {
      startSession({ type: "open" });
    }
  }, [autoStart, status.phase, startSession]);

  // A session records one variant, so a mid-session change restarts it, or
  // the new variant would stay unexplored in Feature Discovery: startSession
  // saves the current one and starts the same config under the new variant (a
  // structured session restarts at 0 of N). Idle changes need no restart.
  const prevVariantRef = useRef({
    distanceConvention,
    distanceMode,
    flashcardMode,
    spotCheckMode,
    timed,
  });
  useEffect(() => {
    const prev = prevVariantRef.current;
    const variantChanged =
      prev.flashcardMode !== flashcardMode ||
      prev.spotCheckMode !== spotCheckMode ||
      prev.distanceMode !== distanceMode ||
      prev.distanceConvention !== distanceConvention ||
      prev.timed !== timed;
    prevVariantRef.current = {
      distanceConvention,
      distanceMode,
      flashcardMode,
      spotCheckMode,
      timed,
    };
    if (!variantChanged || statusRef.current.phase !== "active") {
      return;
    }
    startSession(statusRef.current.session.config);
  }, [
    flashcardMode,
    spotCheckMode,
    distanceMode,
    distanceConvention,
    timed,
    startSession,
  ]);

  useSessionAutoSave({
    discardSession,
    requestFinalization,
    setStatus,
    stackKey,
    statusRef,
    tryFinalizeSession,
    trySaveCheckpoint,
  });

  const activeSession = deriveActiveSession(status);

  return {
    activeSession,
    dismissSummary,
    handleAnswer,
    startNewSession,
    startSession,
    status,
    stopSession,
  };
};
