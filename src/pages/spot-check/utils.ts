import type { PlayingCard } from "../../types/playingcard";

export type PuzzleState =
  | { mode: "missing"; puzzle: MissingCardPuzzle }
  | { mode: "swapped"; puzzle: SwappedCardsPuzzle }
  | { mode: "moved"; puzzle: MovedCardPuzzle };

interface MissingCardPuzzle {
  cards: PlayingCard[];
  missingCard: PlayingCard;
  /** 0-based. */
  missingIndex: number;
}

interface SwappedCardsPuzzle {
  cards: PlayingCard[];
  /** 0-based. */
  indexA: number;
  /** 0-based. */
  indexB: number;
}

interface MovedCardPuzzle {
  cards: PlayingCard[];
  movedCard: PlayingCard;
  /** 0-based. */
  newIndex: number;
}

export const removeSingleCard = (
  cards: readonly PlayingCard[]
): MissingCardPuzzle => {
  if (cards.length < 2) {
    throw new Error("removeSingleCard requires at least 2 cards");
  }
  const missingIndex = Math.floor(Math.random() * cards.length);
  const missingCard = cards[missingIndex];
  if (!missingCard) {
    throw new Error(`Invalid index: ${missingIndex}`);
  }
  const result = [
    ...cards.slice(0, missingIndex),
    ...cards.slice(missingIndex + 1),
  ];
  return { cards: result, missingCard, missingIndex };
};

export const swapTwoCards = (
  cards: readonly PlayingCard[]
): SwappedCardsPuzzle => {
  if (cards.length < 2) {
    throw new Error("swapTwoCards requires at least 2 cards");
  }
  const size = cards.length;
  const indexA = Math.floor(Math.random() * size);
  let indexB = Math.floor(Math.random() * (size - 1));
  if (indexB >= indexA) {
    indexB += 1;
  }

  const result = [...cards];
  const cardA = result[indexA];
  const cardB = result[indexB];
  if (!(cardA && cardB)) {
    throw new Error(`Invalid indices: ${indexA}, ${indexB}`);
  }
  result[indexA] = cardB;
  result[indexB] = cardA;

  return { cards: result, indexA, indexB };
};

export const moveCard = (cards: readonly PlayingCard[]): MovedCardPuzzle => {
  if (cards.length < 2) {
    throw new Error("moveCard requires at least 2 cards");
  }
  const size = cards.length;
  const fromIndex = Math.floor(Math.random() * size);
  let toIndex = Math.floor(Math.random() * (size - 1));
  if (toIndex >= fromIndex) {
    toIndex += 1;
  }

  const movedCard = cards[fromIndex];
  if (!movedCard) {
    throw new Error(`Invalid index: ${fromIndex}`);
  }

  const result = [...cards];
  result.splice(fromIndex, 1);
  result.splice(toIndex, 0, movedCard);

  return { cards: result, movedCard, newIndex: toIndex };
};

/**
 * @param index - The 0-based display index the user tapped
 * @param referenceCards - The original (unmodified) card array
 */
export const isSpotCheckAnswerCorrect = (
  card: PlayingCard,
  index: number,
  puzzleState: PuzzleState,
  referenceCards: readonly PlayingCard[]
): boolean => {
  switch (puzzleState.mode) {
    case "missing": {
      const gap = puzzleState.puzzle.missingIndex;
      const len = puzzleState.puzzle.cards.length;
      const before = (gap - 1 + len) % len;
      const after = gap % len;
      return index === before || index === after;
    }
    case "swapped": {
      return (
        card === referenceCards[puzzleState.puzzle.indexA] ||
        card === referenceCards[puzzleState.puzzle.indexB]
      );
    }
    case "moved": {
      // A card moved one place reads the same as its neighbour moved back the
      // other way, so that neighbour, now at the old index, is right too.
      const { movedCard, newIndex } = puzzleState.puzzle;
      const oldIndex = referenceCards.indexOf(movedCard);
      return (
        card === movedCard ||
        (Math.abs(oldIndex - newIndex) === 1 && index === oldIndex)
      );
    }
    default: {
      const _exhaustive: never = puzzleState;
      throw new Error(`Unknown puzzle mode: ${_exhaustive}`);
    }
  }
};
