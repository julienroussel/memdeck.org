import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SessionRecord, TrainingMode } from "../../types/session";
import { TRAINING_MODES } from "../../types/session";
import type { SpotCheckMode } from "../../types/spot-check";
import { isSpotCheckMode } from "../../types/spot-check";
import { includes } from "../../utils/includes";

type Filter = "all" | TrainingMode;

const FLASHCARD_SUB_FILTERS = ["all", "position", "neighbor"] as const;

type FlashcardSubFilter = (typeof FLASHCARD_SUB_FILTERS)[number];

type SpotCheckSubFilter = "all" | SpotCheckMode;

export const isFilter = (value: string): value is Filter =>
  value === "all" || includes(TRAINING_MODES, value);

export const isFlashcardSubFilter = (
  value: string
): value is FlashcardSubFilter => includes(FLASHCARD_SUB_FILTERS, value);

const isSpotCheckSubFilter = (value: string): value is SpotCheckSubFilter =>
  value === "all" || isSpotCheckMode(value);

interface UseAccuracyFilterResult {
  filter: Filter;
  filteredHistory: readonly SessionRecord[];
  filterOptions: Array<{ label: string; value: Filter }>;
  flashcardSubFilter: FlashcardSubFilter;
  flashcardSubFilterOptions: Array<{
    label: string;
    value: FlashcardSubFilter;
  }>;
  handleFilterChange: (value: string) => void;
  handleFlashcardSubFilterChange: (value: string) => void;
  handleSpotCheckSubFilterChange: (value: string) => void;
  spotCheckSubFilter: SpotCheckSubFilter;
  spotCheckSubFilterOptions: Array<{
    label: string;
    value: SpotCheckSubFilter;
  }>;
}

export const useAccuracyFilter = (
  history: readonly SessionRecord[]
): UseAccuracyFilterResult => {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<Filter>("all");
  const [flashcardSubFilter, setFlashcardSubFilter] =
    useState<FlashcardSubFilter>("all");
  const [spotCheckSubFilter, setSpotCheckSubFilter] =
    useState<SpotCheckSubFilter>("all");

  const filterOptions = useMemo<Array<{ label: string; value: Filter }>>(
    () => [
      { label: t("stats.filterAll"), value: "all" },
      { label: t("stats.filterFlashcard"), value: "flashcard" },
      { label: t("stats.filterSpotCheck"), value: "spotcheck" },
      { label: t("stats.filterAcaan"), value: "acaan" },
      { label: t("stats.filterDistance"), value: "distance" },
    ],
    [t]
  );

  const flashcardSubFilterOptions = useMemo<
    Array<{ label: string; value: FlashcardSubFilter }>
  >(
    () => [
      { label: t("stats.filterAll"), value: "all" },
      { label: t("stats.filterPosition"), value: "position" },
      { label: t("stats.filterNeighbor"), value: "neighbor" },
    ],
    [t]
  );

  const spotCheckSubFilterOptions = useMemo<
    Array<{ label: string; value: SpotCheckSubFilter }>
  >(
    () => [
      { label: t("stats.filterAll"), value: "all" },
      { label: t("stats.filterMissing"), value: "missing" },
      { label: t("stats.filterSwapped"), value: "swapped" },
      { label: t("stats.filterMoved"), value: "moved" },
    ],
    [t]
  );

  const handleFilterChange = (value: string) => {
    if (isFilter(value)) {
      setFilter(value);
      if (value !== "flashcard") {
        setFlashcardSubFilter("all");
      }
      if (value !== "spotcheck") {
        setSpotCheckSubFilter("all");
      }
    }
  };

  const handleFlashcardSubFilterChange = (value: string) => {
    if (isFlashcardSubFilter(value)) {
      setFlashcardSubFilter(value);
    }
  };

  const handleSpotCheckSubFilterChange = (value: string) => {
    if (isSpotCheckSubFilter(value)) {
      setSpotCheckSubFilter(value);
    }
  };

  const filteredHistory = useMemo(() => {
    let result =
      filter === "all" ? history : history.filter((r) => r.mode === filter);

    if (filter === "flashcard" && flashcardSubFilter !== "all") {
      result = result.filter((r) => {
        if (r.mode !== "flashcard") {
          return false;
        }
        if (flashcardSubFilter === "neighbor") {
          return r.flashcardMode === "neighbor";
        }
        // Legacy records (no flashcardMode) count as "position".
        return r.flashcardMode !== "neighbor";
      });
    }

    if (filter === "spotcheck" && spotCheckSubFilter !== "all") {
      result = result.filter((r) => {
        if (r.mode !== "spotcheck") {
          return false;
        }
        return r.spotCheckMode === spotCheckSubFilter;
      });
    }

    return result;
  }, [filter, flashcardSubFilter, spotCheckSubFilter, history]);

  return {
    filter,
    filteredHistory,
    filterOptions,
    flashcardSubFilter,
    flashcardSubFilterOptions,
    handleFilterChange,
    handleFlashcardSubFilterChange,
    handleSpotCheckSubFilterChange,
    spotCheckSubFilter,
    spotCheckSubFilterOptions,
  };
};
