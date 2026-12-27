import { DEFAULT_CHOICES_COUNT } from "../constants";
import type { StackLimits } from "../types/stack-limits";
import type { PlayingCardPosition, Stack } from "../types/stacks";
import { getUniqueRandomCard } from "../types/stacks";

export const generateUniqueCardChoices = (
  stack: Stack,
  limits: StackLimits,
  initialChoices: readonly PlayingCardPosition[] = [],
  totalChoices = DEFAULT_CHOICES_COUNT
): PlayingCardPosition[] => {
  const rangeSize = limits.end - limits.start + 1;
  if (totalChoices > rangeSize) {
    throw new Error(
      `totalChoices (${totalChoices}) exceeds range size (${rangeSize})`
    );
  }
  const choices = [...initialChoices];

  while (choices.length < totalChoices) {
    const card = getUniqueRandomCard(stack, choices, limits);
    choices.push(card);
  }

  return choices;
};

export const generateNeighborChoices = (
  stack: Stack,
  answerCard: PlayingCardPosition,
  questionCard: PlayingCardPosition,
  limits: StackLimits,
  totalChoices = DEFAULT_CHOICES_COUNT
): PlayingCardPosition[] => {
  const rangeSize = limits.end - limits.start + 1;
  const effectivePool = rangeSize - 1;
  if (totalChoices > effectivePool) {
    throw new Error(
      `totalChoices (${totalChoices}) exceeds available pool (${effectivePool}) in range ${limits.start}-${limits.end}`
    );
  }

  const excluded = [answerCard, questionCard];
  const choices = [answerCard];

  while (choices.length < totalChoices) {
    const card = getUniqueRandomCard(stack, excluded, limits);
    choices.push(card);
    excluded.push(card);
  }

  return choices;
};
