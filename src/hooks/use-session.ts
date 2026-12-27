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
import { reportDroppedSessionSaveFailure } from "../utils/session-save-failure";
import type { SessionScope } from "../utils/session-scope";
import { getScopeSize, hasScope, withScope } from "../utils/session-scope";
import { useSessionAutoSave } from "./use-session-auto-save";
import { useSessionRecording } from "./use-session-recording";

export type { SessionPhase } from "../types/session";

type UseSessionOptionsBase = {
  stackKey: StackKey;
  autoStart?: boolean;
  timed?: boolean;
};

type RangeOption = { stackLimits?: StackLimits; focusPositions?: undefined };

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

type UseSessionResult = {
  status: SessionPhase;
  startSession: (config: SessionConfig) => void;
  handleAnswer: (outcome: AnswerOutcome) => void;
  startNewSession: () => void;
  activeSession: ActiveSession | null;
  stopSession: () => void;
  dismissSummary: () => void;
};

/**
 * Discriminated result from `tryFinalizeSession` — lets callers distinguish
 * an already-finalized no-op (`duplicate`) from a true write failure
 * (`write-failed`) so they can decide whether to surface the failure to
 * analytics or the user. `finalized` carries the computed summary on success.
 *
 * The `reason` on `write-failed` is `FinalizeFailureReason` — the same union
 * as `FinalizeSessionResult.reason` — so callers can differentiate
 * quota/serialization failures from a corrupt on-disk state where the
 * rollback also failed.
 */
export type TryFinalizeSessionResult =
  | { status: "finalized"; summary: SessionSummary }
  | { status: "duplicate" }
  | { status: "write-failed"; reason: FinalizeFailureReason };

/**
 * What a failed finalization does to the session: stay active so Stop can be
 * retried, or end. A session of the previous stack ends, or it would take the
 * answers given on the new one.
 */
export type OnSaveFailure = "stay-active" | "end";

type PendingFinalization = { session: ActiveSession; onFailure: OnSaveFailure };

/** Result of `trySaveCheckpoint`, the in-progress save made on page hide. */
export type TrySaveCheckpointResult =
  | { status: "saved" }
  | { status: "duplicate" }
  | { status: "write-failed"; reason: FinalizeFailureReason };

export const useSession = (options: UseSessionOptions): UseSessionResult => {
  const { t } = useTranslation();
  // Hold the latest `t` in a ref so the flush and breadcrumb effects' deps
  // don't include `t`. `useTranslation`'s `t` changes identity on language
  // change; if it were in the dep array, switching languages mid-session
  // would re-run the flush effect (wasted work, and risks racing the
  // pending-finalization queue) and re-fire the mount breadcrumb check
  // (already latched, but the ref keeps the intent explicit and the dep
  // list mount-only). Mirrors the pattern in use-session-auto-save.ts.
  //
  // Every latest-value ref in this hook is synced in a layout effect rather
  // than during render: a render React discards (a transition interrupted by
  // a newer navigation) must not leak its values into handlers or the unmount
  // cleanup. Layout effects run before every passive effect in the tree, so
  // the effects below, and useSessionAutoSave's, always read committed values.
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
  // Last successful checkpoint per session id (see trySaveCheckpoint). Every
  // later save of that id passes it on, so the session stays one history
  // record and is counted once in all-time stats. Replaced only on success: a
  // failed save leaves the older one, whose delta then covers the gap.
  const checkpointsRef = useRef<Map<string, SessionCheckpoint>>(new Map());
  // Tracks session ids the auto-finalize effect has already requested
  // finalization for, so unrelated status changes (e.g. a scope-merge
  // re-render after the threshold has been crossed) don't re-fire. The
  // persistence layer additionally dedupes via finalizedIdsRef.
  const requestedFinalizationIdsRef = useRef<Set<string>>(new Set());

  // Tick counter used to force a re-render after a ref-only mutation
  // (e.g. queueing a session for finalization). The flush effect below
  // depends on `flushTick` so it runs whenever a caller bumps the tick
  // (and on initial mount). Every code path that queues work calls
  // `triggerFlush`, so the effect is guaranteed to fire after the queue
  // is populated.
  const [flushTick, setFlushTick] = useState(0);
  const triggerFlush = useCallback(() => {
    setFlushTick((n) => n + 1);
  }, []);

  /**
   * Deduplicating wrapper around finalizeSession. Returns a discriminated
   * status so callers (e.g. the unmount and page-exit paths in
   * useSessionAutoSave) can distinguish "already finalized" (no-op) from
   * a true write failure that warrants surfacing to analytics.
   *
   * The id is added to `finalizedIdsRef` ONLY on a successful write so that
   * a failed save can be retried from a subsequent path (e.g. user taps Stop
   * again after clearing storage).
   */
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

  /**
   * Saves the active session without ending it, for the page-hide path: the
   * page may be killed while hidden, or come back and carry on with the same
   * session. A no-op once the id is finalized.
   */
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

  /**
   * Queues a session for the flush effect: Stop, the stack-change auto-save and
   * the structured auto-finalize. Snapshots the scope at queue time, so no
   * caller depends on effect order; a session of another stack keeps its own.
   */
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

  // If the user changes the stack range (or Flashcard's focus list)
  // mid-session, the in-memory game reducer resets to the new pool but the
  // active session's snapshot is stale — recorded answers would be persisted
  // under the original scope. Re-snapshot when the scope changes so the
  // persisted record describes the scope in effect when it ends.
  //
  // This effect MUST run before the finalization-flush effect below: when a
  // scope change happens in the same render as a stopSession() call, the
  // queued pendingFinalizationRef is what the flush effect persists. This
  // effect patches that ref FIRST so the persisted record reflects the new
  // scope. A stack switch changes the scope too, but the session then
  // belongs to the previous stack and keeps its own (see `hasScope`).
  useEffect(() => {
    if (statusRef.current.phase !== "active") {
      return;
    }
    const scope = toScope(focusPositions, stackLimits);
    if (hasScope(statusRef.current.session, stackKey, scope)) {
      return;
    }
    // If a stop / auto-complete already queued this session for finalization,
    // patch the queued reference too — otherwise the persisted record carries
    // the pre-update scope.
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

  // Flush effect — depends on `flushTick`, which every queueing path
  // (`requestFinalization`, etc.) bumps via `triggerFlush`. The effect picks
  // up `pendingFinalizationRef` whenever the tick changes (and on initial
  // mount to drain anything queued during the first render). Using `[]` here
  // would only run once on mount and silently break structured session
  // completion; depending on `flushTick` instead bounds re-runs to the cases
  // where work was actually queued.
  //
  // We inline dedupe + finalizeSession here (rather than reusing
  // tryFinalizeSession) so we can distinguish "already finalized" from
  // "persistence failed" via the discriminated FinalizeSessionResult, and only
  // transition to the summary phase on a successful write. On failure we
  // surface a Mantine notification so the user knows the session wasn't saved.
  // A recoverable failure KEEPS `phase: "active"` so the user can retry Stop
  // after clearing storage, unless the request said to end the session; an
  // unrecoverable one (corrupt / corrupt-prior-state) ends it, see below.
  useEffect(() => {
    // `flushTick` is purely a trigger — value is irrelevant. The early return
    // also keeps the dep list satisfied (linter requires a usage, not just an
    // entry). On first mount no finalization has been requested.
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
    // Report every failure reason, so each one is observable in GA. Per reason:
    //  - corrupt / corrupt-prior-state: retry won't help; tell user to clear
    //    storage. Mark the session id as finalized so no other path retries
    //    it, and return to idle: a session left active here would make every
    //    later Stop a silent no-op, so the session could never end.
    //  - serialize-failed / write-failed: keep phase: "active" so the user
    //    can retry Stop after clearing space, unless `onFailure` is "end":
    //    then end it as above, with a toast saying it was discarded.
    // Either way the toast reports the loss, so the breadcrumb a failed hide
    // save left for this session goes: the next mount would report it again.
    const isUnrecoverable =
      result.reason === "corrupt" || result.reason === "corrupt-prior-state";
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
    // Leave phase: "active" intact so the user can retry Stop. The pending ref
    // has been cleared above, so this effect won't loop.
  }, [flushTick]);

  // On mount, surface a "last save failed" breadcrumb left by the page-exit or
  // hide auto-save path (which can't rely on a notification being seen while
  // the page is closing or in the background). Two layers of idempotence:
  //   1. lastSaveBreadcrumbCheckedRef — within-mount: prevents re-render
  //      re-fire.
  //   2. sessionStorage sentinel keyed on breadcrumb.failedAt — across
  //      mounts in the same tab: backstop when clearLastSaveFailedBreadcrumb
  //      cannot persist and the breadcrumb pins (issue #629). A new
  //      breadcrumb with a different failedAt naturally invalidates it.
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
    // Sentinel check before clear: in the stuck-breadcrumb scenario, every
    // mount would otherwise re-enter the failing clear path and fire
    // analytics.trackError on every reload. Skipping clear when the sentinel
    // already matches is safe — clear was attempted at least once on the
    // prior mount.
    if (hasLastSaveFailedNotificationBeenShown(breadcrumb.failedAt)) {
      return;
    }
    clearLastSaveFailedBreadcrumb();
    // Mark before show: a (defensive) notifications.show throw must not
    // allow the notification to re-fire on the next mount. `tRef` keeps the
    // latest translation available without putting `t` in the dep list
    // (which would re-fire this on language change).
    markLastSaveFailedNotificationShown(breadcrumb.failedAt);
    notifications.show({
      color: "yellow",
      message: tRef.current("errors.lastSaveFailed.message"),
      title: tRef.current("errors.lastSaveFailed.title"),
    });
  }, []);

  const startSession = useCallback(
    (config: SessionConfig) => {
      // Auto-save current active session if it meets minimum threshold.
      // The previous session is dropped either way (the new one replaces it),
      // so a failed save is reported here.
      // A finalization already queued for it is this same save: drop it, or
      // the flush effect would save it again once the ids are cleared below.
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
      if (mode === "flashcard") {
        session = {
          ...baseSession,
          flashcardMode: flashcardMode ?? "bothmodes",
          focusPositions: scopeRef.current.focusPositions,
          mode: "flashcard" as const,
        };
      } else if (mode === "spotcheck") {
        session = {
          ...baseSession,
          mode: "spotcheck" as const,
          spotCheckMode: spotCheckMode ?? "missing",
        };
      } else if (mode === "distance") {
        session = {
          ...baseSession,
          distanceConvention: distanceConvention ?? "cyclic",
          distanceMode: distanceMode ?? "both",
          mode: "distance" as const,
        };
      } else {
        session = { ...baseSession, mode: "acaan" as const };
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
    ] // stackLimits and focusPositions removed, accessed via scopeRef
  );

  const { recordCorrect, recordIncorrect, recordQuestionAdvanced } =
    useSessionRecording({
      setStatus,
    });

  // Auto-finalize a structured session when its question target is reached.
  // Driven by the COMMITTED status so increments queued by recordCorrect /
  // recordIncorrect that ran in the same event handler as
  // recordQuestionAdvanced are reflected in the persisted record. The dedupe
  // ref keys on session.id so unrelated status changes (e.g. a scope-merge
  // re-render) don't re-fire after the threshold has already been requested;
  // the persistence layer additionally dedupes via finalizedIdsRef.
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

  // Auto-starting an open session means training is tracked from the moment the
  // user visits the page. Sessions with fewer than 3 questions are discarded
  // (see meetsMinimumSaveThreshold), so brief visits don't pollute history.
  //
  // Two triggers, both gated on idle:
  //  1. Initial mount with autoStart already true — the common case (a direct
  //     visit, or a deep-link stripped before this effect first ran).
  //  2. autoStart flipping false → true. Callers pass `autoStart:
  //     !deepLinkPending`, so this fires exactly when a `?try=`/`?timed=`
  //     deep-link is consumed on an already-mounted page — the post-session
  //     "Try it" (#698), which re-navigates to the same page the user just
  //     finished a session on. The single-shot `initialMountRef` alone would
  //     never re-fire there, leaving the preselected variant idle.
  // A plain Stop or summary dismiss returns to idle WITHOUT changing autoStart,
  // so neither is a re-arm signal — they must not auto-restart a session.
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

  // A session records one variant (sub-mode, convention, timed), copied in by
  // startSession. Changing any of them mid-session would otherwise save every
  // question under the variant the session started with, so the new variant
  // would stay unexplored in Feature Discovery. Restart instead: startSession
  // saves the current session under its own variant (when it meets the save
  // threshold) and starts a fresh one with the same config under the new one.
  // A structured session therefore restarts at 0 of N in the new variant.
  // Changes while idle (a deep-link preselect) need no restart.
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
