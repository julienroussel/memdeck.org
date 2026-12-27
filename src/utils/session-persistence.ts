import {
  ALL_TIME_STATS_LSK,
  MAX_SESSION_HISTORY,
  SESSION_HISTORY_LSK,
} from "../constants";
import { eventBus } from "../services/event-bus";
import type {
  ActiveSession,
  AllTimeStats,
  AllTimeStatsEntry,
  Encouragement,
  SessionRecord,
  SessionSummary,
} from "../types/session";
import { isRecordedFocusPositions } from "./focus-positions";
import { dispatchKeyChange, probeStoredValue } from "./localstorage";
import type { SaveFailureReason } from "./session-breadcrumbs";
import { clearLastSaveFailedBreadcrumbForSession } from "./session-breadcrumbs";
import { calculateAccuracy } from "./session-formatting";
import { createEmptyStatsEntry, statsKey } from "./session-stats";
import { isAllTimeStats, isSessionRecordArray } from "./session-typeguards";

export const buildSessionRecord = (session: ActiveSession): SessionRecord => {
  const endTime = Date.now();
  const endedAt = new Date(endTime).toISOString();
  const durationSeconds = Math.round(
    (endTime - new Date(session.startedAt).getTime()) / 1000
  );

  const baseRecord = {
    accuracy: calculateAccuracy(session.successes, session.fails),
    bestStreak: session.bestStreak,
    config: session.config,
    durationSeconds,
    endedAt,
    fails: session.fails,
    id: session.id,
    questionsCompleted: session.questionsCompleted,
    stackKey: session.stackKey,
    stackLimits: session.stackLimits,
    startedAt: session.startedAt,
    successes: session.successes,
    timed: session.timed,
  };

  switch (session.mode) {
    case "flashcard": {
      // `isSessionRecord` refuses a record with both a focus list and
      // `stackLimits`, or with a list it would not accept, and one refused
      // record makes the whole history unreadable.
      const focusPositions = isRecordedFocusPositions(session.focusPositions)
        ? session.focusPositions
        : undefined;
      return {
        ...baseRecord,
        flashcardMode: session.flashcardMode,
        focusPositions,
        mode: "flashcard" as const,
        stackLimits: focusPositions ? undefined : session.stackLimits,
      };
    }
    case "spotcheck":
      return {
        ...baseRecord,
        mode: "spotcheck" as const,
        spotCheckMode: session.spotCheckMode,
      };
    case "distance":
      return {
        ...baseRecord,
        distanceConvention: session.distanceConvention,
        distanceMode: session.distanceMode,
        mode: "distance" as const,
      };
    case "acaan":
      return { ...baseRecord, mode: "acaan" as const };
    default: {
      const _exhaustive: never = session;
      return _exhaustive;
    }
  }
};

// A read error counts as corrupt: it cannot be told apart from intact data we
// cannot read, so refusing to overwrite is the safe default.
const probeSessionHistory = ():
  | {
      status: "ready";
      history: SessionRecord[];
    }
  | { status: "corrupt" } => {
  const probe = probeStoredValue<SessionRecord[]>(
    SESSION_HISTORY_LSK,
    isSessionRecordArray
  );
  if (probe.status === "corrupt" || probe.status === "read-error") {
    return { status: "corrupt" };
  }
  return {
    history: probe.status === "valid" ? probe.value : [],
    status: "ready",
  };
};

const probeAllTimeStats = ():
  | {
      status: "ready";
      stats: AllTimeStats;
    }
  | { status: "corrupt" } => {
  const probe = probeStoredValue<AllTimeStats>(
    ALL_TIME_STATS_LSK,
    isAllTimeStats
  );
  if (probe.status === "corrupt" || probe.status === "read-error") {
    return { status: "corrupt" };
  }
  return {
    stats: probe.status === "valid" ? probe.value : {},
    status: "ready",
  };
};

const computeEncouragement = (
  record: SessionRecord,
  previousAvgAccuracy: number | null,
  isNewGlobalBestStreak: boolean
): Encouragement => {
  if (record.accuracy === 1) {
    return { key: "session.encouragement.perfect" };
  }
  if (previousAvgAccuracy === null) {
    return { key: "session.encouragement.greatStart" };
  }
  if (isNewGlobalBestStreak) {
    return {
      key: "session.encouragement.newBestStreak",
      params: { count: record.bestStreak },
    };
  }
  if (record.accuracy > previousAvgAccuracy) {
    return { key: "session.encouragement.improvement" };
  }
  if (record.accuracy >= 0.8) {
    return { key: "session.encouragement.consistent" };
  }
  if (record.accuracy >= 0.5) {
    return { key: "session.encouragement.progress" };
  }
  return { key: "session.encouragement.keepGoing" };
};

export const computeSessionSummary = (
  record: SessionRecord,
  history: readonly SessionRecord[],
  allTimeStats: AllTimeStats
): SessionSummary => {
  const key = statsKey(record.mode, record.stackKey);

  const relevantHistory = history
    .filter((r) => r.id !== record.id && statsKey(r.mode, r.stackKey) === key)
    .slice(0, 5);

  const previousAverageAccuracy =
    relevantHistory.length > 0
      ? relevantHistory.reduce((sum, r) => sum + r.accuracy, 0) /
        relevantHistory.length
      : null;

  const statsEntry = allTimeStats[key];
  const isNewGlobalBestStreak =
    statsEntry !== undefined &&
    record.bestStreak > statsEntry.globalBestStreak &&
    record.bestStreak > 0;

  const isAccuracyImprovement =
    previousAverageAccuracy !== null &&
    record.accuracy > previousAverageAccuracy;

  const encouragement = computeEncouragement(
    record,
    previousAverageAccuracy,
    isNewGlobalBestStreak
  );

  return {
    encouragement,
    isAccuracyImprovement,
    isNewGlobalBestStreak,
    previousAverageAccuracy,
    record,
  };
};

/**
 * - `write-failed`: a `setItem` failed; the on-disk state is consistent (rolled back if needed).
 * - `corrupt`: the rollback write failed too, so history and all-time stats are out of sync.
 * - `corrupt-prior-state`: a stored blob failed validation and was not overwritten; callers
 *   stop the auto-retry loop.
 */
export type FinalizeFailureReason = SaveFailureReason;

export type FinalizeSessionResult =
  | { ok: true; summary: SessionSummary }
  | { ok: false; reason: FinalizeFailureReason };

// `record` lets a later save of the same id add only what changed since; the
// summary compares against `baselineEntry`, the stats before the first save.
export interface SessionCheckpoint {
  baselineEntry: AllTimeStatsEntry | undefined;
  record: SessionRecord;
}

type CheckpointSessionResult =
  | { ok: true; checkpoint: SessionCheckpoint }
  | { ok: false; reason: FinalizeFailureReason };

/**
 * Without `checkpoint`, the full counts are added even if the id is already in history, so a
 * retry after a `corrupt` failure repairs the stats; in-mount retries are guarded by
 * `finalizedIdsRef` in `use-session.ts`, and a cross-tab double finalize over-counts by one.
 * SESSION_COMPLETED fires on failure too: GA counts `saved: false` as Save Failed.
 */
export const finalizeSession = (
  session: ActiveSession,
  checkpoint?: SessionCheckpoint
): FinalizeSessionResult => {
  const record = buildSessionRecord(session);
  const result = saveRecord(record, checkpoint);
  eventBus.emit.SESSION_COMPLETED({
    accuracy: record.accuracy,
    mode: record.mode,
    questionsCompleted: record.questionsCompleted,
    saved: result.ok,
  });
  if (!result.ok) {
    return result;
  }
  const key = statsKey(record.mode, record.stackKey);
  const summaryStats: AllTimeStats =
    checkpoint === undefined
      ? result.prevAllTimeStats
      : { ...result.prevAllTimeStats, [key]: checkpoint.baselineEntry };
  return {
    ok: true,
    summary: computeSessionSummary(record, result.prevHistory, summaryStats),
  };
};

// Pass the previous checkpoint of the same session so its stats are not counted
// twice, and hand the returned one to the next save.
export const checkpointSession = (
  session: ActiveSession,
  previous?: SessionCheckpoint
): CheckpointSessionResult => {
  const record = buildSessionRecord(session);
  const result = saveRecord(record, previous);
  if (!result.ok) {
    return result;
  }
  const baselineEntry =
    previous === undefined
      ? result.prevAllTimeStats[statsKey(record.mode, record.stackKey)]
      : previous.baselineEntry;
  return { checkpoint: { baselineEntry, record }, ok: true };
};

// Counts within a session only grow, so the deltas from `previous` are >= 0.
const addRecordToStatsEntry = (
  entry: AllTimeStatsEntry | undefined,
  record: SessionRecord,
  previous: SessionRecord | undefined
): AllTimeStatsEntry => {
  const base = entry ?? createEmptyStatsEntry();
  return {
    globalBestStreak: Math.max(base.globalBestStreak, record.bestStreak),
    totalFails: base.totalFails + record.fails - (previous?.fails ?? 0),
    totalQuestions:
      base.totalQuestions +
      record.questionsCompleted -
      (previous?.questionsCompleted ?? 0),
    totalSessions: base.totalSessions + (previous === undefined ? 1 : 0),
    totalSuccesses:
      base.totalSuccesses + record.successes - (previous?.successes ?? 0),
  };
};

type SaveRecordResult =
  | { ok: true; prevHistory: SessionRecord[]; prevAllTimeStats: AllTimeStats }
  | { ok: false; reason: FinalizeFailureReason };

const saveRecord = (
  record: SessionRecord,
  checkpoint: SessionCheckpoint | undefined
): SaveRecordResult => {
  // Collapsing corruption into `[]`/`{}` here would overwrite every prior
  // session and stat irreversibly.
  const historyProbe = probeSessionHistory();
  const statsProbe = probeAllTimeStats();
  if (historyProbe.status === "corrupt" || statsProbe.status === "corrupt") {
    return { ok: false, reason: "corrupt-prior-state" };
  }

  const prevHistory = historyProbe.history;
  const prevAllTimeStats = statsProbe.stats;

  // The record ended last, so it goes first; an earlier entry with its id
  // (a checkpoint, or a retry after a `corrupt` failure) is replaced.
  const nextHistory = [
    record,
    ...prevHistory.filter((r) => r.id !== record.id),
  ];
  if (nextHistory.length > MAX_SESSION_HISTORY) {
    nextHistory.length = MAX_SESSION_HISTORY;
  }

  const key = statsKey(record.mode, record.stackKey);
  const nextAllTimeStats: AllTimeStats = {
    ...prevAllTimeStats,
    [key]: addRecordToStatsEntry(
      prevAllTimeStats[key],
      record,
      checkpoint?.record
    ),
  };

  const serialized = serializePayloads(
    nextHistory,
    nextAllTimeStats,
    prevHistory
  );
  if (serialized === null) {
    return { ok: false, reason: "serialize-failed" };
  }

  const writeResult = persistSerialized(serialized);
  if (!writeResult.ok) {
    return writeResult;
  }
  // A failed save of this session on page hide left a breadcrumb; this save
  // supersedes it.
  clearLastSaveFailedBreadcrumbForSession(record.id);
  return { ok: true, prevAllTimeStats, prevHistory };
};

interface SerializedPayloads {
  nextAllTimeStr: string;
  nextHistoryStr: string;
  prevHistoryStr: string;
}

// Serialized before any write, so a stringify failure writes nothing. GA reporting
// is left to the callers in use-session.ts and use-session-auto-save.ts, which hold
// the context; reporting here too would double-count.
const serializePayloads = (
  nextHistory: readonly SessionRecord[],
  nextAllTimeStats: AllTimeStats,
  prevHistory: readonly SessionRecord[]
): SerializedPayloads | null => {
  try {
    return {
      nextAllTimeStr: JSON.stringify(nextAllTimeStats),
      nextHistoryStr: JSON.stringify(nextHistory),
      prevHistoryStr: JSON.stringify(prevHistory),
    };
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(
        "[localStorage] Failed to serialize session payload:",
        error
      );
    }
    return null;
  }
};

const safeSetItem = (key: string, value: string): boolean => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(`[localStorage] Failed to write key "${key}":`, error);
    }
    return false;
  }
};

// The native `storage` event only reaches other tabs. The write has already
// persisted, so a throw here must not turn into a save failure.
const announceKeyChange = (key: string): void => {
  try {
    dispatchKeyChange(key);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(
        `[localStorage] dispatchKeyChange threw for "${key}":`,
        error
      );
    }
  }
};

type PersistResult =
  { ok: true } | { ok: false; reason: "write-failed" | "corrupt" };

// Once the history write succeeds, every branch announces history: a rollback
// writes re-serialized bytes that need not match, and a failed one leaves the new
// history. Announcing after the writes settle means a subscriber never re-reads
// history ahead of the matching stats.
const persistSerialized = (serialized: SerializedPayloads): PersistResult => {
  if (!safeSetItem(SESSION_HISTORY_LSK, serialized.nextHistoryStr)) {
    return { ok: false, reason: "write-failed" };
  }

  if (safeSetItem(ALL_TIME_STATS_LSK, serialized.nextAllTimeStr)) {
    announceKeyChange(SESSION_HISTORY_LSK);
    announceKeyChange(ALL_TIME_STATS_LSK);
    return { ok: true };
  }

  try {
    localStorage.setItem(SESSION_HISTORY_LSK, serialized.prevHistoryStr);
  } catch (rollbackError) {
    // No GA report: the callers report the "corrupt" result, so one here
    // would double-count.
    if (import.meta.env.DEV) {
      console.error(
        `[localStorage] Failed to roll back "${SESSION_HISTORY_LSK}":`,
        rollbackError
      );
    }
    announceKeyChange(SESSION_HISTORY_LSK);
    return { ok: false, reason: "corrupt" };
  }
  announceKeyChange(SESSION_HISTORY_LSK);
  return { ok: false, reason: "write-failed" };
};
