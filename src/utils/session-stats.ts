import type {
  AllTimeStatsEntry,
  StatsKey,
  TrainingMode,
} from "../types/session";
import type { StackKey } from "../types/stacks";

export const statsKey = (mode: TrainingMode, stackKey: StackKey): StatsKey =>
  `${mode}:${stackKey}`;

// `as` justified: a `StatsKey` is built by `statsKey()` or checked by
// `isStatsKey()`, so it is always `"{TrainingMode}:{StackKey}"`.
export const parseStatsKey = (
  key: StatsKey
): { mode: TrainingMode; stackKey: StackKey } => {
  const separatorIndex = key.indexOf(":");
  return {
    mode: key.slice(0, separatorIndex) as TrainingMode,
    stackKey: key.slice(separatorIndex + 1) as StackKey,
  };
};

export const createEmptyStatsEntry = (): AllTimeStatsEntry => ({
  globalBestStreak: 0,
  totalFails: 0,
  totalQuestions: 0,
  totalSessions: 0,
  totalSuccesses: 0,
});

export const aggregateStatsEntries = (
  entries: readonly AllTimeStatsEntry[]
): AllTimeStatsEntry => {
  const result = createEmptyStatsEntry();
  for (const entry of entries) {
    result.totalSessions += entry.totalSessions;
    result.totalQuestions += entry.totalQuestions;
    result.totalSuccesses += entry.totalSuccesses;
    result.totalFails += entry.totalFails;
    result.globalBestStreak = Math.max(
      result.globalBestStreak,
      entry.globalBestStreak
    );
  }
  return result;
};
