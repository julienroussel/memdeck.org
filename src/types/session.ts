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

export interface ActiveSessionBase {
  bestStreak: number;
  config: SessionConfig;
  currentStreak: number;
  fails: number;
  id: string;
  questionsCompleted: number;
  stackKey: StackKey;
  stackLimits?: StackLimits;
  startedAt: string;
  successes: number;
  timed: boolean;
}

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

interface SessionRecordBase {
  accuracy: number;
  bestStreak: number;
  config: SessionConfig;
  durationSeconds: number;
  endedAt: string;
  fails: number;
  id: string;
  questionsCompleted: number;
  stackKey: StackKey;
  // Plain numbers: the DeckPosition brand does not survive JSON. Spelled out so
  // a new StackLimits field does not silently widen the persisted shape.
  stackLimits?: { start: number; end: number };
  startedAt: string;
  successes: number;
  timed?: boolean;
}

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

export interface AllTimeStatsEntry {
  globalBestStreak: number;
  totalFails: number;
  totalQuestions: number;
  totalSessions: number;
  totalSuccesses: number;
}

export type StatsKey = `${TrainingMode}:${StackKey}`;

export type AllTimeStats = Partial<Record<StatsKey, AllTimeStatsEntry>>;

type EncouragementMessages = (typeof en)["session"]["encouragement"];
type EncouragementKey =
  `session.encouragement.${keyof EncouragementMessages & string}`;

export interface Encouragement {
  key: EncouragementKey;
  params?: Record<string, number>;
}

export interface SessionSummary {
  encouragement: Encouragement;
  isAccuracyImprovement: boolean;
  isNewGlobalBestStreak: boolean;
  previousAverageAccuracy: number | null;
  record: SessionRecord;
}

export interface AnswerOutcome {
  correct: boolean;
  questionAdvanced: boolean;
}

export type SessionPhase =
  | { phase: "idle" }
  | { phase: "active"; session: ActiveSession }
  | { phase: "summary"; summary: SessionSummary };
