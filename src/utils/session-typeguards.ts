import { DECK_SIZE } from "../constants";
import { isDistanceConvention, isDistanceMode } from "../types/distance";
import { isFlashcardMode } from "../types/flashcard";
import type {
  AllTimeStats,
  SessionConfig,
  SessionRecord,
  StatsKey,
  TrainingMode,
} from "../types/session";
import { TRAINING_MODES } from "../types/session";
import { isSpotCheckMode } from "../types/spot-check";
import { stacks } from "../types/stacks";
import { isRecordedFocusPositions } from "./focus-positions";
import { includes } from "./includes";

const VALID_STACK_KEYS: ReadonlySet<string> = new Set(Object.keys(stacks));

const isNonNegativeInteger = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

const isFiniteNumber = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v);

const isFraction = (v: unknown): v is number =>
  isFiniteNumber(v) && v >= 0 && v <= 1;

const isISODateString = (v: unknown): v is string => {
  if (typeof v !== "string") {
    return false;
  }
  const parsed = new Date(v);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === v;
};
const VALID_TRAINING_MODES: ReadonlySet<string> = new Set(TRAINING_MODES);

const isOptionalStackLimits = (value: object): boolean => {
  if (!("stackLimits" in value) || value.stackLimits === undefined) {
    return true;
  }
  const sl = value.stackLimits;
  return (
    typeof sl === "object" &&
    sl !== null &&
    "start" in sl &&
    "end" in sl &&
    typeof sl.start === "number" &&
    typeof sl.end === "number" &&
    Number.isInteger(sl.start) &&
    Number.isInteger(sl.end) &&
    sl.start >= 1 &&
    sl.start <= DECK_SIZE &&
    sl.end >= 1 &&
    sl.end <= DECK_SIZE &&
    sl.start <= sl.end
  );
};

const isOptionalTimed = (value: object): boolean =>
  !("timed" in value) ||
  value.timed === undefined ||
  typeof value.timed === "boolean";

const isSessionConfig = (value: unknown): value is SessionConfig => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (!("type" in value)) {
    return false;
  }
  if (value.type === "open") {
    return true;
  }
  // Not checked against SESSION_PRESETS: stored records may use a retired preset.
  return (
    value.type === "structured" &&
    "totalQuestions" in value &&
    isNonNegativeInteger(value.totalQuestions) &&
    value.totalQuestions >= 1
  );
};

export const isSessionRecord = (value: unknown): value is SessionRecord => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  if (
    !(
      "id" in value &&
      "mode" in value &&
      "stackKey" in value &&
      "config" in value &&
      "startedAt" in value &&
      "endedAt" in value &&
      "durationSeconds" in value &&
      "successes" in value &&
      "fails" in value &&
      "questionsCompleted" in value &&
      "accuracy" in value &&
      "bestStreak" in value
    )
  ) {
    return false;
  }
  if (
    !(
      typeof value.id === "string" &&
      typeof value.mode === "string" &&
      includes(TRAINING_MODES, value.mode) &&
      typeof value.stackKey === "string" &&
      VALID_STACK_KEYS.has(value.stackKey) &&
      isSessionConfig(value.config) &&
      isISODateString(value.startedAt) &&
      isISODateString(value.endedAt) &&
      isFiniteNumber(value.durationSeconds) &&
      isNonNegativeInteger(value.successes) &&
      isNonNegativeInteger(value.fails) &&
      isNonNegativeInteger(value.questionsCompleted) &&
      isFraction(value.accuracy) &&
      isNonNegativeInteger(value.bestStreak)
    )
  ) {
    return false;
  }
  if (!isOptionalStackLimits(value)) {
    return false;
  }
  if (!isOptionalTimed(value)) {
    return false;
  }
  // `as` justified: system boundary, validated structurally above; TS cannot
  // widen `object` to the string-indexable record the per-mode checks index.
  return validatePerModeFields(value as Record<string, unknown>);
};

// Fields of other modes: a record carrying one is corrupt, not just
// structurally wider.
const FOREIGN_MODE_FIELDS = {
  acaan: [
    "flashcardMode",
    "focusPositions",
    "spotCheckMode",
    "distanceMode",
    "distanceConvention",
  ],
  distance: ["flashcardMode", "focusPositions", "spotCheckMode"],
  flashcard: ["spotCheckMode", "distanceMode", "distanceConvention"],
  spotcheck: [
    "flashcardMode",
    "focusPositions",
    "distanceMode",
    "distanceConvention",
  ],
} as const satisfies Record<TrainingMode, readonly string[]>;

// Only a missing key or `undefined` counts as absent: an explicit `null` is
// corrupt and would otherwise reach reducers that do not expect it.
const hasOwn = (obj: object, key: string): boolean => Object.hasOwn(obj, key);

const hasNoForeignModeFields = (
  value: Record<string, unknown>,
  mode: keyof typeof FOREIGN_MODE_FIELDS
): boolean =>
  FOREIGN_MODE_FIELDS[mode].every(
    (key) => !hasOwn(value, key) || value[key] === undefined
  );

const validatePerModeFields = (value: Record<string, unknown>): boolean => {
  switch (value.mode) {
    case "flashcard":
      return (
        isOptionalEnumField(value, "flashcardMode", isFlashcardMode) &&
        isOptionalEnumField(
          value,
          "focusPositions",
          isRecordedFocusPositions
        ) &&
        !(
          value.focusPositions !== undefined && value.stackLimits !== undefined
        ) &&
        hasNoForeignModeFields(value, "flashcard")
      );
    case "acaan":
      return hasNoForeignModeFields(value, "acaan");
    case "spotcheck":
      return (
        isOptionalEnumField(value, "spotCheckMode", isSpotCheckMode) &&
        hasNoForeignModeFields(value, "spotcheck")
      );
    case "distance":
      return (
        isOptionalEnumField(value, "distanceMode", isDistanceMode) &&
        isOptionalEnumField(
          value,
          "distanceConvention",
          isDistanceConvention
        ) &&
        hasNoForeignModeFields(value, "distance")
      );
    default:
      return false;
  }
};

const isOptionalEnumField = <T>(
  value: Record<string, unknown>,
  field: string,
  guard: (v: unknown) => v is T
): boolean => {
  const fieldValue = value[field];
  return fieldValue === undefined || guard(fieldValue);
};

export const isSessionRecordArray = (
  value: unknown
): value is SessionRecord[] =>
  Array.isArray(value) && value.every(isSessionRecord);

export const isStatsKey = (key: string): key is StatsKey => {
  const separatorIndex = key.indexOf(":");
  if (separatorIndex === -1) {
    return false;
  }
  const mode = key.slice(0, separatorIndex);
  const stack = key.slice(separatorIndex + 1);
  return VALID_TRAINING_MODES.has(mode) && VALID_STACK_KEYS.has(stack);
};

export const isAllTimeStats = (value: unknown): value is AllTimeStats => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  // `as` justified: system boundary, validated below; `Object.entries` needs a
  // `Record<string, unknown>` and `value` is only `object`.
  const record = value as Record<string, unknown>;
  return Object.entries(record).every(([key, entry]) => {
    if (!isStatsKey(key)) {
      return false;
    }
    if (typeof entry !== "object" || entry === null) {
      return false;
    }
    if (
      !(
        "totalSessions" in entry &&
        "totalQuestions" in entry &&
        "totalSuccesses" in entry &&
        "totalFails" in entry &&
        "globalBestStreak" in entry
      )
    ) {
      return false;
    }
    return (
      isNonNegativeInteger(entry.totalSessions) &&
      isNonNegativeInteger(entry.totalQuestions) &&
      isNonNegativeInteger(entry.totalSuccesses) &&
      isNonNegativeInteger(entry.totalFails) &&
      isNonNegativeInteger(entry.globalBestStreak)
    );
  });
};
