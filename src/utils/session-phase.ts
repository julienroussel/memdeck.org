import type {
  ActiveSession,
  AnswerOutcome,
  SessionConfig,
  SessionPhase,
} from "../types/session";

export const deriveActiveSession = (
  status: SessionPhase
): ActiveSession | null => (status.phase === "active" ? status.session : null);

type StructuredActiveSession = ActiveSession & {
  config: Extract<SessionConfig, { type: "structured" }>;
};

export const deriveIsStructuredSession = (
  activeSession: ActiveSession | null
): activeSession is StructuredActiveSession =>
  activeSession !== null && activeSession.config.type === "structured";

export const applyAnswerOutcome = (
  outcome: AnswerOutcome,
  callbacks: {
    recordCorrect: () => void;
    recordIncorrect: () => void;
    recordQuestionAdvanced: () => void;
  }
): void => {
  if (outcome.correct) {
    callbacks.recordCorrect();
  } else {
    callbacks.recordIncorrect();
  }
  if (outcome.questionAdvanced) {
    callbacks.recordQuestionAdvanced();
  }
};

export const meetsMinimumSaveThreshold = (session: ActiveSession): boolean => {
  if (session.config.type === "structured") {
    return session.questionsCompleted > 0;
  }
  // So that briefly visiting a page does not clutter history.
  return session.questionsCompleted >= 3;
};
