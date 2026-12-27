import type { DistanceConvention } from "../types/distance";
import type { StackLimits } from "../types/stack-limits";
import type { DeckPosition } from "../types/stacks";
import { createDeckPosition } from "../types/stacks";

// Both indices must lie inside `limits`: not checked here, the prompt generator
// guarantees it.
export const computeDistance = (
  fromZeroBased: number,
  toZeroBased: number,
  convention: DistanceConvention,
  limits: StackLimits
): number => {
  const cycleSize = limits.end - limits.start + 1;
  const a = fromZeroBased - (limits.start - 1);
  const b = toZeroBased - (limits.start - 1);
  const forward = (((b - a) % cycleSize) + cycleSize) % cycleSize;
  if (forward === 0) {
    throw new Error("computeDistance called with same card");
  }
  switch (convention) {
    case "cyclic":
      return forward;
    case "signed":
      if (forward * 2 === cycleSize) {
        return forward;
      }
      return forward * 2 > cycleSize ? forward - cycleSize : forward;
    default: {
      const _exhaustive: never = convention;
      return _exhaustive;
    }
  }
};

export const applyOffset = (
  fromZeroBased: number,
  offset: number,
  limits: StackLimits
): { zeroBased: number; index: DeckPosition } => {
  const cycleSize = limits.end - limits.start + 1;
  const a = fromZeroBased - (limits.start - 1);
  const target = (((a + offset) % cycleSize) + cycleSize) % cycleSize;
  const zeroBased = limits.start - 1 + target;
  return { index: createDeckPosition(zeroBased + 1), zeroBased };
};

export const getValidDistanceRange = (
  convention: DistanceConvention,
  cycleSize: number
): readonly number[] => {
  switch (convention) {
    case "cyclic":
      return Array.from({ length: cycleSize - 1 }, (_, i) => i + 1);
    case "signed": {
      const min = -Math.ceil(cycleSize / 2) + 1;
      const max = Math.floor(cycleSize / 2);
      const result: number[] = [];
      for (let n = min; n <= max; n += 1) {
        if (n !== 0) {
          result.push(n);
        }
      }
      return result;
    }
    default: {
      const _exhaustive: never = convention;
      return _exhaustive;
    }
  }
};

// Returns fewer than `count` when the range is too small: callers must check
// `MIN_DISTANCE_RANGE` first.
export const pickComputeDistractors = (
  answer: number,
  convention: DistanceConvention,
  cycleSize: number,
  count: number
): number[] => {
  const candidates = getValidDistanceRange(convention, cycleSize).filter(
    (v) => v !== answer
  );
  const buckets = new Map<number, number[]>();
  for (const v of candidates) {
    const d = Math.abs(v - answer);
    const bucket = buckets.get(d);
    if (bucket === undefined) {
      buckets.set(d, [v]);
    } else {
      bucket.push(v);
    }
  }
  const sortedDistances = [...buckets.keys()].sort((a, b) => a - b);
  const result: number[] = [];
  for (const d of sortedDistances) {
    const bucket = buckets.get(d);
    if (bucket === undefined) {
      continue;
    }
    for (let i = bucket.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const a = bucket[i];
      const b = bucket[j];
      if (a !== undefined && b !== undefined) {
        bucket[i] = b;
        bucket[j] = a;
      }
    }
    for (const v of bucket) {
      result.push(v);
      if (result.length === count) {
        return result;
      }
    }
  }
  return result;
};

export const pickRandomOffset = (
  convention: DistanceConvention,
  cycleSize: number
): number => {
  const valid = getValidDistanceRange(convention, cycleSize);
  const idx = Math.floor(Math.random() * valid.length);
  const value = valid[idx];
  if (value === undefined) {
    throw new Error(`pickRandomOffset: empty range for cycleSize=${cycleSize}`);
  }
  return value;
};
