import { useCallback } from "react";
import { WHATS_NEW_LAST_SEEN_LSK } from "../constants";
import { WHATS_NEW_ENTRIES } from "../data/whats-new";
import { useLocalDb } from "../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../utils/localstorage-telemetry";

const isStringOrNull = (value: unknown): value is string | null =>
  typeof value === "string" || value === null;

// Keyed on the entry id, not its date, so the badge re-arms only for a new entry.
export const useUnseenWhatsNew = (): {
  hasUnseen: boolean;
  markLatestSeen: () => void;
} => {
  const [lastSeen, setLastSeen] = useLocalDb<string | null>(
    WHATS_NEW_LAST_SEEN_LSK,
    null,
    isStringOrNull,
    {
      onCorrupt: reportLocalDbCorruption,
      onWriteFailed: handleLocalDbWriteFailed,
    }
  );

  const latestId = WHATS_NEW_ENTRIES[0]?.id ?? null;
  const hasUnseen = latestId !== null && latestId !== lastSeen;

  const markLatestSeen = useCallback(() => {
    if (hasUnseen) {
      setLastSeen(latestId);
    }
  }, [hasUnseen, setLastSeen, latestId]);

  return { hasUnseen, markLatestSeen };
};
