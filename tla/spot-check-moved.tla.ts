/**
 * Spot Check, "moved" puzzles. Checks the real `isSpotCheckAnswerCorrect`.
 * `move` repeats `moveCard`'s two splices with its random draws as parameters.
 * Bound: 10 cards, the smallest range the page plays (`MIN_SPOT_CHECK_RANGE`).
 */
import { isSpotCheckAnswerCorrect } from "../src/pages/spot-check/utils";
import type { PlayingCard } from "../src/types/playingcard";
import { mnemonica } from "../src/types/stacks/mnemonica";

type Index = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

const stack: readonly PlayingCard[] = mnemonica.order.slice(0, 10);

let moved: { from: Index; to: Index } | null = null;

export const move = (from: Index, to: Index) => {
  if (moved === null && from !== to) {
    moved = { from, to };
  }
};

const without = (cards: readonly PlayingCard[], index: number) => [
  ...cards.slice(0, index),
  ...cards.slice(index + 1),
];

const insert = (
  cards: readonly PlayingCard[],
  index: number,
  card: PlayingCard
) => [...cards.slice(0, index), card, ...cards.slice(index)];

/** Putting this one card back where it belongs restores the stack. */
const explainsTheBoard = (board: PlayingCard[], index: number): boolean => {
  const card = board[index];
  if (card === undefined) {
    return false;
  }
  return insert(without(board, index), stack.indexOf(card), card).every(
    (c, i) => c === stack[i]
  );
};

export const everyRightAnswerIsAccepted = (): boolean => {
  const movedCard = moved === null ? undefined : stack[moved.from];
  if (moved === null || movedCard === undefined) {
    return true;
  }
  const cards = insert(without(stack, moved.from), moved.to, movedCard);
  const puzzle = { cards, movedCard, newIndex: moved.to };
  return cards.every(
    (card, index) =>
      !explainsTheBoard(cards, index) ||
      isSpotCheckAnswerCorrect(card, index, { mode: "moved", puzzle }, stack)
  );
};
