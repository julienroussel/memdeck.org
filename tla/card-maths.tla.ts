/**
 * Distance, neighbour and cut-depth arithmetic, all from the real source.
 * Bound: ranges and cards drawn from the edge positions below. Passes.
 */
import type { DistanceConvention } from "../src/types/distance";
import { createDeckPosition, getCardAt } from "../src/types/stacks";
import { mnemonica } from "../src/types/stacks/mnemonica";
import { calculateCutDepth } from "../src/utils/acaan-scenario";
import {
  applyOffset,
  computeDistance,
  getValidDistanceRange,
} from "../src/utils/distance";
import { getNeighborCard } from "../src/utils/neighbor";

type Position = 1 | 2 | 7 | 8 | 47 | 52;
type Convention = DistanceConvention;
type Question = {
  start: Position;
  end: Position;
  from: Position;
  to: Position;
  convention: Convention;
};

let question: Question | null = null;

export const ask = (
  start: Position,
  end: Position,
  from: Position,
  to: Position,
  convention: Convention
) => {
  const inRange = (n: number) => n >= start && n <= end;
  if (
    question === null &&
    end - start + 1 >= 6 &&
    from !== to &&
    inRange(from) &&
    inRange(to)
  ) {
    question = { convention, end, from, start, to };
  }
};

const limitsOf = ({ start, end }: Question) => ({
  end: createDeckPosition(end),
  start: createDeckPosition(start),
});

const distanceOf = (q: Question): number =>
  computeDistance(q.from - 1, q.to - 1, q.convention, limitsOf(q));

export const distanceLandsOnTheTarget = (): boolean =>
  question === null ||
  applyOffset(question.from - 1, distanceOf(question), limitsOf(question))
    .index === question.to;

export const distanceIsAValidChoice = (): boolean =>
  question === null ||
  getValidDistanceRange(
    question.convention,
    question.end - question.start + 1
  ).includes(distanceOf(question));

export const beforeUndoesAfter = (): boolean => {
  if (question === null) {
    return true;
  }
  const limits = limitsOf(question);
  const card = {
    card: getCardAt(mnemonica.order, question.from - 1),
    index: createDeckPosition(question.from),
  };
  const after = getNeighborCard(mnemonica.order, card, "after", limits);
  const back = getNeighborCard(mnemonica.order, after, "before", limits);
  return back.index === question.from;
};

/** Cutting `depth` cards from the top moves position p to p - depth (mod 52). */
export const cutBringsTheCardToTheTarget = (): boolean => {
  if (question === null) {
    return true;
  }
  const depth = calculateCutDepth(
    createDeckPosition(question.from),
    createDeckPosition(question.to)
  );
  return ((question.from - 1 - depth + 52) % 52) + 1 === question.to;
};
