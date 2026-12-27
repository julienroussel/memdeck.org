import { useCallback, useMemo } from "react";
import { FOCUS_POSITIONS_LSK } from "../../constants";
import { useStackLimits } from "../../hooks/use-stack-limits";
import { analytics } from "../../services/analytics";
import type { DeckPosition, StackKey } from "../../types/stacks";
import { stacks } from "../../types/stacks";
import { isFocusPositionList } from "../../utils/focus-positions";
import { useLocalDb } from "../../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../../utils/localstorage-telemetry";
import type { SessionScope } from "../../utils/session-scope";
import type { FlashcardPool } from "./flashcard-pool";
import { getPoolSize } from "./flashcard-pool";

const NO_FOCUS: readonly DeckPosition[] = [];

interface UseFlashcardPoolResult {
  focusPositions: readonly DeckPosition[];
  pool: FlashcardPool;
  poolSize: number;
  /** Spread into `useSession`'s options. */
  sessionScope: SessionScope;
  /** An empty list clears it. */
  setFocusPositions: (positions: readonly DeckPosition[]) => void;
}

/**
 * One key per stack, so a corrupt list falls back to no focus without touching
 * other stacks: the corrupt-lock `useStackLimits` needs has nothing to protect.
 */
export const useFlashcardPool = (
  stackKey: StackKey
): UseFlashcardPoolResult => {
  const { limits } = useStackLimits(stackKey);
  const [focusPositions, setStoredPositions] = useLocalDb<
    readonly DeckPosition[]
  >(`${FOCUS_POSITIONS_LSK}-${stackKey}`, NO_FOCUS, isFocusPositionList, {
    onCorrupt: reportLocalDbCorruption,
    onWriteFailed: handleLocalDbWriteFailed,
  });

  const pool = useMemo<FlashcardPool>(
    () =>
      focusPositions.length > 0
        ? { kind: "focus", positions: focusPositions }
        : { kind: "range", limits },
    [focusPositions, limits]
  );

  const sessionScope: SessionScope =
    pool.kind === "focus"
      ? { focusPositions: pool.positions }
      : { stackLimits: pool.limits };

  const setFocusPositions = useCallback(
    (positions: readonly DeckPosition[]) => {
      setStoredPositions(positions, {
        onSuccess: () => {
          analytics.trackEvent(
            "Settings",
            positions.length > 0
              ? "Focus Positions Set"
              : "Focus Positions Cleared",
            `${stacks[stackKey].name} (${positions.length})`
          );
        },
      });
    },
    [setStoredPositions, stackKey]
  );

  return {
    focusPositions,
    pool,
    poolSize: getPoolSize(pool),
    sessionScope,
    setFocusPositions,
  };
};
