import { useCallback, useMemo } from "react";
import {
  DISCOVERY_MIN_SESSIONS,
  DISCOVERY_SNOOZE_SESSIONS,
  FEATURE_DISCOVERY_LSK,
  SHARE_NUDGE_DISMISSED_LSK,
} from "../constants";
import { analytics } from "../services/analytics";
import type {
  DiscoverySurface,
  FeatureDiscoveryState,
  FeatureSuggestion,
} from "../types/discovery";
import type { SessionRecord } from "../types/session";
import { isFeatureDiscoveryState } from "../utils/discovery-typeguards";
import { deriveFeatureUsage } from "../utils/feature-usage";
import { useLocalDb } from "../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../utils/localstorage-telemetry";
import { isShareNudgePending } from "../utils/share-nudge-eligibility";
import {
  SUGGESTION_CATALOG,
  TOTAL_SUGGESTIONS,
} from "../utils/suggestion-catalog";
import { useAllTimeStats } from "./use-all-time-stats";
import { useSessionHistory } from "./use-session-history";

const DEFAULT_DISCOVERY_STATE: FeatureDiscoveryState = {
  dismissed: [],
  snoozedUntil: 0,
};

const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

export interface UseFeatureDiscoveryResult {
  /** Retires the suggestion permanently. */
  accept: (id: string, surface: DiscoverySurface) => void;
  /** Retires the suggestion and snoozes the whole surface for a few sessions. */
  dismiss: (id: string, surface: DiscoverySurface) => void;
  exploredCount: number;
  nextSuggestion: FeatureSuggestion | null;
  totalCount: number;
}

export interface UseFeatureDiscoveryOptions {
  /**
   * The just-finished session. Restricting suggestions to its mode is the
   * load-bearing effect. Folding it into usage is belt-and-suspenders: the
   * surface mounts after `finalizeSession`, and `useLocalDb`'s `getSnapshot`
   * re-reads localStorage every render, so history already includes it.
   */
  completedRecord?: SessionRecord;
}

export const useFeatureDiscovery = (
  options: UseFeatureDiscoveryOptions = {}
): UseFeatureDiscoveryResult => {
  const { completedRecord } = options;
  const { history } = useSessionHistory();
  const { getGlobalStats } = useAllTimeStats();
  const { totalSessions } = getGlobalStats();

  const [state, setState] = useLocalDb<FeatureDiscoveryState>(
    FEATURE_DISCOVERY_LSK,
    DEFAULT_DISCOVERY_STATE,
    isFeatureDiscoveryState,
    {
      onCorrupt: reportLocalDbCorruption,
      onWriteFailed: handleLocalDbWriteFailed,
    }
  );

  // Read-only mirror so the card reappears once the share nudge is dismissed.
  const [shareDismissed] = useLocalDb<boolean>(
    SHARE_NUDGE_DISMISSED_LSK,
    false,
    isBoolean,
    { onCorrupt: reportLocalDbCorruption }
  );

  const usage = useMemo(
    () =>
      deriveFeatureUsage(
        completedRecord
          ? [
              completedRecord,
              ...history.filter((record) => record.id !== completedRecord.id),
            ]
          : history
      ),
    [history, completedRecord]
  );

  const exploredCount = useMemo(
    () =>
      SUGGESTION_CATALOG.filter((suggestion) => suggestion.isUsed(usage))
        .length,
    [usage]
  );

  const nextSuggestion = useMemo<FeatureSuggestion | null>(() => {
    // One card at a time: yield while the share nudge is still pending.
    if (isShareNudgePending(shareDismissed, totalSessions)) {
      return null;
    }
    // On the summary surface `getSnapshot` already returns the post-completion
    // all-time stats, so `totalSessions` counts the just-finished session: no +1.
    if (totalSessions < DISCOVERY_MIN_SESSIONS) {
      return null;
    }
    if (totalSessions < state.snoozedUntil) {
      return null;
    }

    const candidates = SUGGESTION_CATALOG.filter(
      (suggestion) =>
        suggestion.isApplicable(usage) &&
        !suggestion.isUsed(usage) &&
        !state.dismissed.includes(suggestion.id) &&
        (completedRecord ? suggestion.mode === completedRecord.mode : true)
    );

    const mostUsedBoost = (suggestion: FeatureSuggestion): number =>
      suggestion.mode === usage.mostUsedMode ? 0 : 1;
    const sorted = [...candidates].sort((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority - b.priority;
      }
      const boostDelta = mostUsedBoost(a) - mostUsedBoost(b);
      if (boostDelta !== 0) {
        return boostDelta;
      }
      return SUGGESTION_CATALOG.indexOf(a) - SUGGESTION_CATALOG.indexOf(b);
    });
    return sorted[0] ?? null;
  }, [shareDismissed, totalSessions, state, usage, completedRecord]);

  const accept = useCallback(
    (id: string, surface: DiscoverySurface): void => {
      setState(
        (prev) => ({
          ...prev,
          dismissed: prev.dismissed.includes(id)
            ? prev.dismissed
            : [...prev.dismissed, id],
        }),
        {
          onSuccess: () =>
            analytics.trackFeatureSuggestionAccepted(id, surface),
        }
      );
    },
    [setState]
  );

  const dismiss = useCallback(
    (id: string, surface: DiscoverySurface): void => {
      setState(
        (prev) => ({
          dismissed: prev.dismissed.includes(id)
            ? prev.dismissed
            : [...prev.dismissed, id],
          snoozedUntil: totalSessions + DISCOVERY_SNOOZE_SESSIONS,
        }),
        {
          onSuccess: () =>
            analytics.trackFeatureSuggestionDismissed(id, surface),
        }
      );
    },
    [setState, totalSessions]
  );

  return {
    accept,
    dismiss,
    exploredCount,
    nextSuggestion,
    totalCount: TOTAL_SUGGESTIONS,
  };
};
