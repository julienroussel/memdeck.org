import type en from "../i18n/locales/en.json";

type FlashcardI18nKey = `flashcard.${keyof (typeof en)["flashcard"] & string}`;

const FLASHCARD_MODE_OPTIONS = [
  {
    descriptionKey: "flashcard.modeCardOnlyDescription",
    labelKey: "flashcard.modeCardOnly",
    value: "cardonly",
  },
  {
    descriptionKey: "flashcard.modeBothModesDescription",
    labelKey: "flashcard.modeBothModes",
    value: "bothmodes",
  },
  {
    descriptionKey: "flashcard.modeNumberOnlyDescription",
    labelKey: "flashcard.modeNumberOnly",
    value: "numberonly",
  },
  {
    descriptionKey: "flashcard.modeNeighborDescription",
    labelKey: "flashcard.modeNeighbor",
    value: "neighbor",
  },
] as const satisfies ReadonlyArray<{
  value: string;
  labelKey: FlashcardI18nKey;
  descriptionKey: FlashcardI18nKey;
}>;

export type FlashcardMode = (typeof FLASHCARD_MODE_OPTIONS)[number]["value"];

export const isFlashcardMode = (value: unknown): value is FlashcardMode =>
  typeof value === "string" &&
  FLASHCARD_MODE_OPTIONS.some((opt) => opt.value === value);

export const NEIGHBOR_DIRECTION_OPTIONS = [
  { labelKey: "flashcard.neighborBefore", value: "before" },
  { labelKey: "flashcard.neighborAfter", value: "after" },
  { labelKey: "flashcard.neighborRandom", value: "random" },
] as const satisfies ReadonlyArray<{
  value: string;
  labelKey: FlashcardI18nKey;
}>;

export type NeighborDirection =
  (typeof NEIGHBOR_DIRECTION_OPTIONS)[number]["value"];

export const isNeighborDirection = (
  value: unknown
): value is NeighborDirection =>
  typeof value === "string" &&
  NEIGHBOR_DIRECTION_OPTIONS.some((opt) => opt.value === value);

export const PRIMARY_MODE_OPTIONS = [
  { labelKey: "flashcard.modePosition", value: "position" },
  { labelKey: "flashcard.modeNeighbor", value: "neighbor" },
] as const satisfies ReadonlyArray<{
  value: string;
  labelKey: FlashcardI18nKey;
}>;

type PrimaryMode = (typeof PRIMARY_MODE_OPTIONS)[number]["value"];

export const POSITION_SUB_MODE_OPTIONS = [
  { labelKey: "flashcard.subModeCard", value: "cardonly" },
  { labelKey: "flashcard.subModeNumber", value: "numberonly" },
  { labelKey: "flashcard.subModeBoth", value: "bothmodes" },
] as const satisfies ReadonlyArray<{
  value: string;
  labelKey: FlashcardI18nKey;
}>;

type PositionSubMode = (typeof POSITION_SUB_MODE_OPTIONS)[number]["value"];

export const isPrimaryMode = (value: unknown): value is PrimaryMode =>
  typeof value === "string" &&
  PRIMARY_MODE_OPTIONS.some((opt) => opt.value === value);

export const isPositionSubMode = (value: unknown): value is PositionSubMode =>
  typeof value === "string" &&
  POSITION_SUB_MODE_OPTIONS.some((opt) => opt.value === value);

export const toPrimaryMode = (mode: FlashcardMode): PrimaryMode =>
  mode === "neighbor" ? "neighbor" : "position";

export const toPositionSubMode = (mode: FlashcardMode): PositionSubMode =>
  mode === "neighbor" ? "bothmodes" : mode;

export const toFlashcardMode = (
  primary: PrimaryMode,
  subMode: PositionSubMode
): FlashcardMode => (primary === "neighbor" ? "neighbor" : subMode);
