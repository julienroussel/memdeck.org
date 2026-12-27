import type {
  ActiveSession,
  ActiveSessionBase,
  SessionRecord,
  SessionSummary,
} from "../types/session";

type FlashcardVariant<T> = Extract<T, { mode: "flashcard" }>;

// Any other variant names its `mode` and the fields only it has; the shared
// fields come from the defaults.
type VariantOverrides<T extends { mode: string }, Union> = T extends unknown
  ? Partial<T> & Pick<T, "mode" | Exclude<keyof T, keyof Union>>
  : never;

type Overrides<T extends { mode: string }> =
  Partial<FlashcardVariant<T>> | VariantOverrides<T, T>;

const defaultSessionRecord: FlashcardVariant<SessionRecord> = {
  accuracy: 0.8,
  bestStreak: 5,
  config: { totalQuestions: 10, type: "structured" },
  durationSeconds: 300,
  endedAt: "2025-01-01T00:05:00.000Z",
  fails: 2,
  id: "test-id",
  mode: "flashcard",
  questionsCompleted: 10,
  stackKey: "mnemonica",
  startedAt: "2025-01-01T00:00:00.000Z",
  successes: 8,
};

const sharedActiveSession: ActiveSessionBase = {
  bestStreak: 0,
  config: { type: "open" },
  currentStreak: 0,
  fails: 0,
  id: "test-session",
  questionsCompleted: 0,
  stackKey: "mnemonica",
  startedAt: "2025-01-01T00:00:00.000Z",
  successes: 0,
  timed: false,
};

const defaultActiveSession: FlashcardVariant<ActiveSession> = {
  ...sharedActiveSession,
  flashcardMode: "bothmodes",
  mode: "flashcard",
};

export const makeSessionRecord = (
  overrides: Overrides<SessionRecord> = {}
): SessionRecord => ({ ...defaultSessionRecord, ...overrides });

const isFlashcardOverrides = (
  overrides: Overrides<ActiveSession>
): overrides is Partial<FlashcardVariant<ActiveSession>> =>
  overrides.mode === undefined || overrides.mode === "flashcard";

export const makeActiveSession = (
  overrides: Overrides<ActiveSession> = {}
): ActiveSession =>
  isFlashcardOverrides(overrides)
    ? { ...defaultActiveSession, ...overrides }
    : { ...sharedActiveSession, ...overrides };

export const makeSummary = (
  overrides: Partial<SessionSummary> = {}
): SessionSummary => ({
  encouragement: { key: "session.encouragement.consistent" },
  isAccuracyImprovement: false,
  isNewGlobalBestStreak: false,
  previousAverageAccuracy: null,
  record: makeSessionRecord({
    config: { type: "open" },
    id: "test-record",
  }),
  ...overrides,
});
