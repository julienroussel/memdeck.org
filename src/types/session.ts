import type en from "../i18n/locales/en.json";
import type { DistanceConvention, DistanceMode } from "./distance";
import type { FlashcardMode } from "./flashcard";
import type { SpotCheckMode } from "./spot-check";
import type { StackLimits } from "./stack-limits";
import type { DeckPosition, StackKey } from "./stacks";

export const TRAINING_MODES = [
  "flashcard",
  "acaan",
  "spotcheck",
  "distance",
] as const;
export type TrainingMode = (typeof TRAINING_MODES)[number];

export const SESSION_PRESETS = [10, 20, 30, 52] as const;

export type SessionConfig =
  { type: "structured"; totalQuestions: number } | { type: "open" };

export type ActiveSessionBase = {
  id: string;
  stackKey: StackKey;
  config: SessionConfig;
  startedAt: string;
  successes: number;
  fails: number;
  questionsCompleted: number;
  currentStreak: number;
  bestStreak: number;
  stackLimits?: StackLimits;
  timed: boolean;
};

export type ActiveSession =
  | (ActiveSessionBase & {
      mode: "flashcard";
      flashcardMode: FlashcardMode;
      /** The Flashcard focus list in effect, which replaces `stackLimits` while set. */
      focusPositions?: readonly DeckPosition[];
    })
  | (ActiveSessionBase & { mode: "acaan" })
  | (ActiveSessionBase & { mode: "spotcheck"; spotCheckMode: SpotCheckMode })
  | (ActiveSessionBase & {
      mode: "distance";
      distanceMode: DistanceMode;
      distanceConvention: DistanceConvention;
    });

type SessionRecordBase = {
  id: string;
  stackKey: StackKey;
  config: SessionConfig;
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  successes: number;
  fails: number;
  questionsCompleted: number;
  accuracy: number;
  bestStreak: number;
  // Plain numbers: the DeckPosition brand does not survive JSON. Spelled out so
  // a new StackLimits field does not silently widen the persisted shape.
  stackLimits?: { start: number; end: number };
  timed?: boolean;
};

export type SessionRecord =
  | (SessionRecordBase & {
      mode: "flashcard";
      flashcardMode?: FlashcardMode;
      // Brand erased for the same reason as `stackLimits`. Set instead of
      // `stackLimits` when the session trained a focus list.
      focusPositions?: readonly number[];
    })
  | (SessionRecordBase & { mode: "acaan" })
  | (SessionRecordBase & {
      mode: "spotcheck";
      spotCheckMode?: SpotCheckMode;
    })
  | (SessionRecordBase & {
      mode: "distance";
      distanceMode?: DistanceMode;
      distanceConvention?: DistanceConvention;
    });

export type AllTimeStatsEntry = {
  totalSessions: number;
  totalQuestions: number;
  totalSuccesses: number;
  totalFails: number;
  globalBestStreak: number;
};

export type StatsKey = `${TrainingMode}:${StackKey}`;

export type AllTimeStats = Partial<Record<StatsKey, AllTimeStatsEntry>>;

type EncouragementMessages = (typeof en)["session"]["encouragement"];
type EncouragementKey =
  `session.encouragement.${keyof EncouragementMessages & string}`;

export type Encouragement = {
  key: EncouragementKey;
  params?: Record<string, number>;
};

export type SessionSummary = {
  record: SessionRecord;
  encouragement: Encouragement;
  isAccuracyImprovement: boolean;
  isNewGlobalBestStreak: boolean;
  previousAverageAccuracy: number | null;
};

export type AnswerOutcome = {
  correct: boolean;
  questionAdvanced: boolean;
};

export type SessionPhase =
  | { phase: "idle" }
  | { phase: "active"; session: ActiveSession }
  | { phase: "summary"; summary: SessionSummary };
