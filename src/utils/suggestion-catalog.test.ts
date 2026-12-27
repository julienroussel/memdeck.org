import { describe, expect, it } from "vitest";
import { ROUTES } from "../constants";
import type { UsageFlags } from "../types/discovery";
import { isDistanceConvention, isDistanceMode } from "../types/distance";
import { isFlashcardMode } from "../types/flashcard";
import type { TrainingMode } from "../types/session";
import { isSpotCheckMode } from "../types/spot-check";
import { SUGGESTION_CATALOG, TOTAL_SUGGESTIONS } from "./suggestion-catalog";

/** The guards each mode page passes to `useSuggestionDeepLink` for `?try=`. */
const TRY_VALUE_GUARDS: Record<TrainingMode, (value: unknown) => boolean> = {
  acaan: () => false,
  distance: (value) => isDistanceMode(value) || isDistanceConvention(value),
  flashcard: isFlashcardMode,
  spotcheck: isSpotCheckMode,
};

const noUsage = (): UsageFlags => ({
  distanceConventions: { cyclic: false, signed: false },
  distanceModes: { apply: false, both: false, compute: false },
  flashcardModes: {
    bothmodes: false,
    cardonly: false,
    neighbor: false,
    numberonly: false,
  },
  modes: { acaan: false, distance: false, flashcard: false, spotcheck: false },
  mostUsedMode: null,
  spotCheckModes: { missing: false, moved: false, swapped: false },
  timedModes: {
    acaan: false,
    distance: false,
    flashcard: false,
    spotcheck: false,
  },
});

const allFalse: UsageFlags = noUsage();

const allTrue: UsageFlags = {
  distanceConventions: { cyclic: true, signed: true },
  distanceModes: { apply: true, both: true, compute: true },
  flashcardModes: {
    bothmodes: true,
    cardonly: true,
    neighbor: true,
    numberonly: true,
  },
  modes: { acaan: true, distance: true, flashcard: true, spotcheck: true },
  mostUsedMode: "flashcard",
  spotCheckModes: { missing: true, moved: true, swapped: true },
  timedModes: { acaan: true, distance: true, flashcard: true, spotcheck: true },
};

const singleUsedCases: { id: string; usage: UsageFlags }[] = [
  {
    id: "mode-spotcheck",
    usage: { ...noUsage(), modes: { ...noUsage().modes, spotcheck: true } },
  },
  {
    id: "mode-distance",
    usage: { ...noUsage(), modes: { ...noUsage().modes, distance: true } },
  },
  {
    id: "mode-acaan",
    usage: { ...noUsage(), modes: { ...noUsage().modes, acaan: true } },
  },
  {
    id: "flashcard-numberonly",
    usage: {
      ...noUsage(),
      flashcardModes: { ...noUsage().flashcardModes, numberonly: true },
    },
  },
  {
    id: "flashcard-neighbor",
    usage: {
      ...noUsage(),
      flashcardModes: { ...noUsage().flashcardModes, neighbor: true },
    },
  },
  {
    id: "spotcheck-swapped",
    usage: {
      ...noUsage(),
      spotCheckModes: { ...noUsage().spotCheckModes, swapped: true },
    },
  },
  {
    id: "spotcheck-moved",
    usage: {
      ...noUsage(),
      spotCheckModes: { ...noUsage().spotCheckModes, moved: true },
    },
  },
  {
    id: "distance-apply",
    usage: {
      ...noUsage(),
      distanceModes: { ...noUsage().distanceModes, apply: true },
    },
  },
  {
    id: "distance-signed",
    usage: {
      ...noUsage(),
      distanceConventions: { ...noUsage().distanceConventions, signed: true },
    },
  },
  {
    id: "flashcard-timed",
    usage: {
      ...noUsage(),
      timedModes: { ...noUsage().timedModes, flashcard: true },
    },
  },
  {
    id: "spotcheck-timed",
    usage: {
      ...noUsage(),
      timedModes: { ...noUsage().timedModes, spotcheck: true },
    },
  },
  {
    id: "distance-timed",
    usage: {
      ...noUsage(),
      timedModes: { ...noUsage().timedModes, distance: true },
    },
  },
  {
    id: "acaan-timed",
    usage: {
      ...noUsage(),
      timedModes: { ...noUsage().timedModes, acaan: true },
    },
  },
];

describe("SUGGESTION_CATALOG", () => {
  it("contains 13 suggestions and TOTAL_SUGGESTIONS matches", () => {
    expect(SUGGESTION_CATALOG).toHaveLength(13);
    expect(TOTAL_SUGGESTIONS).toBe(13);
  });

  it("has unique ids", () => {
    const ids = SUGGESTION_CATALOG.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("routes every suggestion to a known ROUTES path", () => {
    const knownRoutes = new Set<string>(Object.values(ROUTES));
    for (const suggestion of SUGGESTION_CATALOG) {
      expect(knownRoutes.has(suggestion.route)).toBe(true);
    }
  });

  it("attaches the expected deepLink per tier", () => {
    for (const suggestion of SUGGESTION_CATALOG) {
      if (suggestion.priority === 1) {
        expect(suggestion.deepLink).toBeUndefined();
      } else if (suggestion.priority === 2) {
        // The target page silently drops a value its own guard rejects.
        expect(suggestion.deepLink?.param).toBe("try");
        expect(
          TRY_VALUE_GUARDS[suggestion.mode](suggestion.deepLink?.value)
        ).toBe(true);
      } else {
        expect(suggestion.deepLink).toEqual({ param: "timed", value: "1" });
      }
    }
  });

  it("marks every suggestion used when all usage flags are set", () => {
    for (const suggestion of SUGGESTION_CATALOG) {
      expect(suggestion.isUsed(allTrue)).toBe(true);
    }
  });

  it("marks no suggestion used when no usage flags are set", () => {
    for (const suggestion of SUGGESTION_CATALOG) {
      expect(suggestion.isUsed(allFalse)).toBe(false);
    }
  });

  it("each suggestion's isUsed reads its own flag and no other", () => {
    for (const { id, usage } of singleUsedCases) {
      for (const suggestion of SUGGESTION_CATALOG) {
        expect(suggestion.isUsed(usage)).toBe(suggestion.id === id);
      }
    }
  });

  it("treats whole modes as always applicable and variants as parent-gated", () => {
    for (const suggestion of SUGGESTION_CATALOG) {
      // Timed items (priority 3) retire once the mode has a timed session.
      expect(suggestion.isApplicable(allTrue)).toBe(suggestion.priority !== 3);
      expect(suggestion.isApplicable(allFalse)).toBe(suggestion.priority === 1);
    }
  });

  it("gates each variant and timed item on its own parent mode and no other", () => {
    const parents: { mode: TrainingMode; gatedIds: string[] }[] = [
      {
        gatedIds: [
          "flashcard-numberonly",
          "flashcard-neighbor",
          "flashcard-timed",
        ],
        mode: "flashcard",
      },
      {
        gatedIds: ["spotcheck-swapped", "spotcheck-moved", "spotcheck-timed"],
        mode: "spotcheck",
      },
      {
        gatedIds: ["distance-apply", "distance-signed", "distance-timed"],
        mode: "distance",
      },
    ];
    for (const { mode, gatedIds } of parents) {
      const usage: UsageFlags = {
        ...noUsage(),
        modes: { ...noUsage().modes, [mode]: true },
      };
      for (const suggestion of SUGGESTION_CATALOG) {
        if (suggestion.priority === 1) {
          expect(suggestion.isApplicable(usage)).toBe(true);
        } else {
          expect(suggestion.isApplicable(usage)).toBe(
            gatedIds.includes(suggestion.id)
          );
        }
      }
    }
  });

  it("offers a timed item only for a mode tried untimed and not yet timed", () => {
    const timedItems = SUGGESTION_CATALOG.filter(
      (s) => s.deepLink?.param === "timed"
    );
    expect(timedItems).toHaveLength(4);

    for (const item of timedItems) {
      const triedUntimed: UsageFlags = {
        ...noUsage(),
        modes: { ...noUsage().modes, [item.mode]: true },
      };
      const triedTimed: UsageFlags = {
        ...triedUntimed,
        timedModes: { ...noUsage().timedModes, [item.mode]: true },
      };

      expect(item.isApplicable(noUsage())).toBe(false);
      expect(item.isApplicable(triedUntimed)).toBe(true);
      expect(item.isUsed(triedUntimed)).toBe(false);
      expect(item.isUsed(triedTimed)).toBe(true);
      expect(item.isApplicable(triedTimed)).toBe(false);
    }
  });
});
