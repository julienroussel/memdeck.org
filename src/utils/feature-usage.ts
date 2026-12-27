import type { UsageFlags } from "../types/discovery";
import type { DistanceConvention, DistanceMode } from "../types/distance";
import type { FlashcardMode } from "../types/flashcard";
import type { SessionRecord, TrainingMode } from "../types/session";
import { TRAINING_MODES } from "../types/session";
import type { SpotCheckMode } from "../types/spot-check";

export const deriveFeatureUsage = (
  history: readonly SessionRecord[]
): UsageFlags => {
  // `Record<…>` annotations, not `satisfies`: the values must widen for mutation
  // while every union member stays a required key.
  const modes: Record<TrainingMode, boolean> = {
    acaan: false,
    distance: false,
    flashcard: false,
    spotcheck: false,
  };
  const flashcardModes: Record<FlashcardMode, boolean> = {
    bothmodes: false,
    cardonly: false,
    neighbor: false,
    numberonly: false,
  };
  const spotCheckModes: Record<SpotCheckMode, boolean> = {
    missing: false,
    moved: false,
    swapped: false,
  };
  const distanceModes: Record<DistanceMode, boolean> = {
    apply: false,
    both: false,
    compute: false,
  };
  const distanceConventions: Record<DistanceConvention, boolean> = {
    cyclic: false,
    signed: false,
  };
  const timedModes: Record<TrainingMode, boolean> = {
    acaan: false,
    distance: false,
    flashcard: false,
    spotcheck: false,
  };
  const counts: Record<TrainingMode, number> = {
    acaan: 0,
    distance: 0,
    flashcard: 0,
    spotcheck: 0,
  };

  for (const record of history) {
    modes[record.mode] = true;
    if (record.timed === true) {
      timedModes[record.mode] = true;
    }
    counts[record.mode] += 1;
    switch (record.mode) {
      case "flashcard":
        if (record.flashcardMode) {
          flashcardModes[record.flashcardMode] = true;
        }
        break;
      case "spotcheck":
        if (record.spotCheckMode) {
          spotCheckModes[record.spotCheckMode] = true;
        }
        break;
      case "distance":
        if (record.distanceMode) {
          distanceModes[record.distanceMode] = true;
        }
        if (record.distanceConvention) {
          distanceConventions[record.distanceConvention] = true;
        }
        break;
      case "acaan":
        break;
      default: {
        record satisfies never;
        break;
      }
    }
  }

  let mostUsedMode: TrainingMode | null = null;
  let maxCount = 0;
  for (const mode of TRAINING_MODES) {
    if (counts[mode] > maxCount) {
      maxCount = counts[mode];
      mostUsedMode = mode;
    }
  }

  return {
    distanceConventions,
    distanceModes,
    flashcardModes,
    modes,
    mostUsedMode,
    spotCheckModes,
    timedModes,
  };
};
