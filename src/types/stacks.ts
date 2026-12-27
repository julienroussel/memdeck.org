import { DECK_SIZE, MAX_RANDOM_ATTEMPTS } from "../constants";
import type { PlayingCard } from "./playingcard";
import type { StackLimits } from "./stack-limits";
import { aronson } from "./stacks/aronson";
import { elephant } from "./stacks/elephant";
import { infinity } from "./stacks/infinity";
import { intuitiva } from "./stacks/intuitiva";
import { memorandum } from "./stacks/memorandum";
import { mnemonica } from "./stacks/mnemonica";
import { particle } from "./stacks/particle";
import { redford } from "./stacks/redford";

// Asserts `length: N` and index 0 only, not the real length: compile-time
// safety relies on stack definitions being `as const` tuples.
type FixedSizeArray<N extends number, T> = N extends 0
  ? never[]
  : {
      0: T;
      length: N;
    } & readonly T[];

export type Stack = FixedSizeArray<52, PlayingCard>;

export const stacks = {
  aronson,
  elephant,
  infinity,
  intuitiva,
  memorandum,
  mnemonica,
  particle,
  redford,
} as const;

export type StackKey = keyof typeof stacks;
export type StackValue = (typeof stacks)[StackKey];

/** 1-based (1-52), unlike the 0-based array index. */
export type DeckPosition = number & { readonly __brand: "DeckPosition" };

export const isDeckPosition = (value: unknown): value is DeckPosition =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= DECK_SIZE;

export const createDeckPosition = (n: number): DeckPosition => {
  if (!isDeckPosition(n)) {
    throw new Error(`Invalid deck position: ${n}. Must be integer 1-52.`);
  }
  return n;
};

export const getCardAt = (stack: Stack, index: number): PlayingCard => {
  const card = stack[index];
  if (!card) {
    throw new Error(`Invalid stack index: ${index}. Must be 0-51.`);
  }
  return card;
};

export interface PlayingCardPosition {
  card: PlayingCard;
  index: DeckPosition;
}

export const getRandomPlayingCard = (
  stack: Stack,
  limits: StackLimits
): PlayingCardPosition => {
  const rangeSize = limits.end - limits.start + 1;
  const randomOffset = Math.floor(Math.random() * rangeSize);
  const zeroBasedIndex = limits.start - 1 + randomOffset;
  return {
    card: getCardAt(stack, zeroBasedIndex),
    index: createDeckPosition(zeroBasedIndex + 1),
  };
};

export const getUniqueRandomCard = (
  stack: Stack,
  existingChoices: PlayingCardPosition[],
  limits: StackLimits
): PlayingCardPosition => {
  const existingIndices = new Set(existingChoices.map((c) => c.index));

  for (let attempt = 0; attempt < MAX_RANDOM_ATTEMPTS; attempt += 1) {
    const randomCard = getRandomPlayingCard(stack, limits);
    if (!existingIndices.has(randomCard.index)) {
      return randomCard;
    }
  }

  for (let i = limits.start - 1; i < limits.end; i += 1) {
    const index = createDeckPosition(i + 1);
    if (!existingIndices.has(index)) {
      return { card: getCardAt(stack, i), index };
    }
  }

  throw new Error(
    `Unable to find unique card in range ${limits.start}-${limits.end} — all cards already selected`
  );
};
