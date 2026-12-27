import { DECK_SIZE } from "../constants";
import type { DeckPosition, StackKey } from "./stacks";
import { createDeckPosition, stacks } from "./stacks";

const VALID_STACK_KEYS: ReadonlySet<string> = new Set(Object.keys(stacks));

export interface StackLimits {
  end: DeckPosition;
  start: DeckPosition;
}

export type StackLimitsRecord = Partial<
  Record<StackKey, { start: number; end: number }>
>;

export const DEFAULT_STACK_LIMITS: StackLimits = {
  end: createDeckPosition(DECK_SIZE),
  start: createDeckPosition(1),
};

export const getRangeSize = (limits: StackLimits): number =>
  limits.end - limits.start + 1;

export const isSameLimits = (
  a: StackLimits | undefined,
  b: StackLimits | undefined
): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.start === b.start &&
    a.end === b.end);

export const isFullDeck = (limits: StackLimits): boolean =>
  limits.start === 1 && limits.end === DECK_SIZE;

export const isStackLimitsRecord = (
  value: unknown
): value is StackLimitsRecord => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  // System boundary: validated structurally below; Object.entries() needs a
  // Record<string, unknown> and `value` is only `object`.
  const record = value as Record<string, unknown>;
  return Object.entries(record).every(([key, entry]) => {
    if (!VALID_STACK_KEYS.has(key)) {
      return false;
    }
    if (typeof entry !== "object" || entry === null) {
      return false;
    }
    return (
      "start" in entry &&
      "end" in entry &&
      typeof entry.start === "number" &&
      typeof entry.end === "number" &&
      Number.isInteger(entry.start) &&
      Number.isInteger(entry.end) &&
      entry.start >= 1 &&
      entry.start <= DECK_SIZE &&
      entry.end >= 1 &&
      entry.end <= DECK_SIZE &&
      entry.start <= entry.end
    );
  });
};
