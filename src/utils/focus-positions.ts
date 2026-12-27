import { DEFAULT_CHOICES_COUNT } from "../constants";
import type { DeckPosition } from "../types/stacks";
import { createDeckPosition, isDeckPosition } from "../types/stacks";

export type FocusPositionsError =
  | { kind: "invalidToken"; token: string }
  | { kind: "outOfRange"; token: string }
  | { kind: "reversedRange"; token: string; fixed: string }
  | { kind: "duplicate"; position: number }
  | { kind: "tooFew"; count: number };

export type FocusPositionsParse =
  | { ok: true; positions: readonly DeckPosition[] }
  | { ok: false; error: FocusPositionsError };

// En and em dashes count as the hyphen, so a pasted "28–31" parses too.
const TOKEN_RE = /^(?<start>\d+)(?:\s*[-\u2013\u2014]\s*(?<end>\d+))?$/u;

const MIN_FORMATTED_RUN = 3;

// A position listed twice is refused rather than merged, so a typo does not go
// unnoticed.
export const parseFocusPositions = (input: string): FocusPositionsParse => {
  const tokens = input
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token !== "");
  if (tokens.length === 0) {
    return { ok: true, positions: [] };
  }
  const seen = new Set<DeckPosition>();
  for (const token of tokens) {
    const groups = TOKEN_RE.exec(token)?.groups;
    const startText = groups?.start;
    if (startText === undefined) {
      return { error: { kind: "invalidToken", token }, ok: false };
    }
    const start = Number(startText);
    const end = Number(groups?.end ?? startText);
    if (!(isDeckPosition(start) && isDeckPosition(end))) {
      return { error: { kind: "outOfRange", token }, ok: false };
    }
    if (start > end) {
      return {
        error: { fixed: `${end}-${start}`, kind: "reversedRange", token },
        ok: false,
      };
    }
    for (let n: number = start; n <= end; n += 1) {
      const position = createDeckPosition(n);
      if (seen.has(position)) {
        return { error: { kind: "duplicate", position }, ok: false };
      }
      seen.add(position);
    }
  }
  // Card-only, index-only and both draw all five choices from the list.
  if (seen.size < DEFAULT_CHOICES_COUNT) {
    return { error: { count: seen.size, kind: "tooFew" }, ok: false };
  }
  return { ok: true, positions: [...seen].sort((a, b) => a - b) };
};

export const formatFocusPositions = (positions: readonly number[]): string => {
  const parts: string[] = [];
  let runStart: number | undefined;
  let runEnd: number | undefined;
  const closeRun = () => {
    if (runStart === undefined || runEnd === undefined) {
      return;
    }
    if (runEnd - runStart + 1 >= MIN_FORMATTED_RUN) {
      parts.push(`${runStart}-${runEnd}`);
      return;
    }
    for (let position = runStart; position <= runEnd; position += 1) {
      parts.push(String(position));
    }
  };
  for (const position of positions) {
    if (runEnd !== undefined && position === runEnd + 1) {
      runEnd = position;
      continue;
    }
    closeRun();
    runStart = position;
    runEnd = position;
  }
  closeRun();
  return parts.join(", ");
};

const isAscendingPositions = (
  value: unknown,
  isAllowedLength: (length: number) => boolean
): value is readonly DeckPosition[] => {
  if (!Array.isArray(value)) {
    return false;
  }
  const items: readonly unknown[] = value;
  if (!isAllowedLength(items.length)) {
    return false;
  }
  let previous = 0;
  for (const item of items) {
    if (!isDeckPosition(item) || item <= previous) {
      return false;
    }
    previous = item;
  }
  return true;
};

export const isFocusPositionList = (
  value: unknown
): value is readonly DeckPosition[] =>
  isAscendingPositions(
    value,
    (length) => length === 0 || length >= DEFAULT_CHOICES_COUNT
  );

// Looser than `isFocusPositionList` on purpose, so a later change to the input
// rules cannot make saved history unreadable.
export const isRecordedFocusPositions = (
  value: unknown
): value is readonly DeckPosition[] =>
  isAscendingPositions(value, (length) => length > 0);

export const isSamePositions = (
  a: readonly DeckPosition[] | undefined,
  b: readonly DeckPosition[] | undefined
): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    a.length === b.length &&
    a.every((position, index) => position === b[index]));
