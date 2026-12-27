import type { NeighborDirection } from "../types/flashcard";
import type { PlayingCard } from "../types/playingcard";
import type { StackLimits } from "../types/stack-limits";
import type { PlayingCardPosition, Stack } from "../types/stacks";
import { createDeckPosition, getCardAt } from "../types/stacks";

export type ResolvedDirection = Exclude<NeighborDirection, "random">;

export const resolveDirection = (
  direction: NeighborDirection
): ResolvedDirection => {
  if (direction === "random") {
    return Math.random() < 0.5 ? "before" : "after";
  }
  return direction;
};

/** Wraps around at the range ends, not the deck ends. */
export const getNeighborCard = (
  stack: Stack,
  questionCard: PlayingCardPosition,
  resolvedDirection: ResolvedDirection,
  limits: StackLimits
): PlayingCardPosition => {
  const rangeSize = limits.end - limits.start + 1;
  const currentIndex = questionCard.index;
  if (currentIndex < limits.start || currentIndex > limits.end) {
    throw new Error(
      `questionCard index ${currentIndex} is outside limits ${limits.start}-${limits.end}`
    );
  }
  const offset = resolvedDirection === "before" ? -1 : 1;
  const positionInRange = currentIndex - limits.start;
  const neighborInRange = (positionInRange + offset + rangeSize) % rangeSize;
  const neighborZeroBased = limits.start - 1 + neighborInRange;
  const neighborIndex = createDeckPosition(neighborZeroBased + 1);
  const neighborCard: PlayingCard = getCardAt(stack, neighborZeroBased);
  return { card: neighborCard, index: neighborIndex };
};
