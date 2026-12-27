import { DECK_SIZE } from "../../constants";
import type { PlayingCard } from "../../types/playingcard";
import type { Stack } from "../../types/stacks";

export const FARO_TYPES = ["in", "out"] as const;

export type FaroType = (typeof FARO_TYPES)[number];

const HALF = DECK_SIZE / 2;

const singleFaro = (
  cards: readonly PlayingCard[],
  type: FaroType
): PlayingCard[] => {
  const top = cards.slice(0, HALF);
  const bottom = cards.slice(HALF);

  return top.flatMap((card, i): [PlayingCard, PlayingCard] => {
    const partner = bottom[i];
    if (!partner) {
      throw new Error(`Invalid index: ${i}`);
    }
    return type === "out" ? [card, partner] : [partner, card];
  });
};

export const applyFaro = (
  cards: Stack,
  type: FaroType,
  count: number
): PlayingCard[] => {
  if (!Number.isFinite(count) || count < 0) {
    return [...cards];
  }
  const n = Math.floor(count);
  let current: PlayingCard[] = [...cards];
  for (let i = 0; i < n; i += 1) {
    current = singleFaro(current, type);
  }
  return current;
};
