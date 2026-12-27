import { DECK_SIZE } from "../constants";
import type { PlayingCard } from "../types/playingcard";
import type { DeckPosition, Stack } from "../types/stacks";
import { createDeckPosition, getCardAt } from "../types/stacks";

export interface AcaanScenario {
  card: PlayingCard;
  cardPosition: DeckPosition;
  targetPosition: DeckPosition;
}

export const getRandomTargetPosition = (
  excludePosition: DeckPosition
): DeckPosition => {
  let position: DeckPosition;
  do {
    position = createDeckPosition(Math.floor(Math.random() * DECK_SIZE) + 1);
  } while (position === excludePosition);
  return position;
};

export const generateAcaanScenario = (stack: Stack): AcaanScenario => {
  const randomIndex = Math.floor(Math.random() * DECK_SIZE);
  const cardPosition = createDeckPosition(randomIndex + 1);
  const card = getCardAt(stack, randomIndex);
  const targetPosition = getRandomTargetPosition(cardPosition);

  return {
    card,
    cardPosition,
    targetPosition,
  };
};

/** Cards to cut from the top so the card at `cardPosition` lands at `targetPosition`. */
export const calculateCutDepth = (
  cardPosition: DeckPosition,
  targetPosition: DeckPosition
): number => (cardPosition - targetPosition + DECK_SIZE) % DECK_SIZE;
