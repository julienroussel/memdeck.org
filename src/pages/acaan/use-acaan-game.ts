import { notifications } from "@mantine/notifications";
import { useCallback, useReducer, useRef } from "react";
import { useTranslation } from "react-i18next";
import { NOTIFICATION_CLOSE_TIMEOUT } from "../../constants";
import { useGameTimer } from "../../hooks/use-game-timer";
import { analytics } from "../../services/analytics";
import { eventBus } from "../../services/event-bus";
import type { GameScore } from "../../types/game";
import type { AnswerOutcome } from "../../types/session";
import type { Stack, StackValue } from "../../types/stacks";
import type { TimerSettings } from "../../types/timer";
import type { AcaanScenario } from "../../utils/acaan-scenario";
import { generateAcaanScenario } from "../../utils/acaan-scenario";
import {
  createInitialState,
  formatCutDepth,
  gameReducer,
  getCurrentCutDepth,
} from "./acaan-game-reducer";

interface UseAcaanGameOptions {
  onAnswer?: (outcome: AnswerOutcome) => void;
}

interface UseAcaanGameResult {
  revealAnswer: () => void;
  scenario: AcaanScenario;
  score: GameScore;
  submitAnswer: (userAnswer: number) => void;
  timeRemaining: number;
  timerDuration: number;
}

export const useAcaanGame = (
  stackOrder: Stack,
  stackName: StackValue["name"],
  timerSettings: TimerSettings,
  options?: UseAcaanGameOptions
): UseAcaanGameResult => {
  const { t } = useTranslation();

  const stackOrderRef = useRef(stackOrder);
  stackOrderRef.current = stackOrder;
  const stackNameRef = useRef(stackName);
  stackNameRef.current = stackName;

  const onAnswerRef = useRef(options?.onAnswer);
  onAnswerRef.current = options?.onAnswer;

  const [state, dispatch] = useReducer(
    gameReducer,
    { stackOrder, timerDuration: timerSettings.duration },
    ({ stackOrder: s, timerDuration }) => createInitialState(s, timerDuration)
  );

  // Reset during render, not in an effect, so a stack change never paints a
  // stale round.
  const prevStackOrderRef = useRef(stackOrder);
  if (prevStackOrderRef.current !== stackOrder) {
    prevStackOrderRef.current = stackOrder;
    dispatch({
      payload: { stackOrder, timerDuration: timerSettings.duration },
      type: "RESET_GAME",
    });
  }

  const buildCutDepthMessage = useCallback(
    (scenario: AcaanScenario): string => {
      const cutDepth = getCurrentCutDepth(scenario);
      return t("acaan.cutDepthMessage", {
        cutDepth: formatCutDepth(cutDepth, t("acaan.cutDepthZero")),
        from: scenario.cardPosition,
        to: scenario.targetPosition,
      });
    },
    [t]
  );

  const createTimeoutAction = useCallback(
    () => ({
      payload: { newScenario: generateAcaanScenario(stackOrderRef.current) },
      type: "TIMEOUT" as const,
    }),
    []
  );

  const handleTimeout = useCallback(() => {
    notifications.show({
      autoClose: NOTIFICATION_CLOSE_TIMEOUT,
      color: "red",
      message: buildCutDepthMessage(state.scenario),
      title: t("acaan.timesUp"),
    });
    eventBus.emit.ACAAN_ANSWER({
      correct: false,
      stackName: stackNameRef.current,
    });
    onAnswerRef.current?.({ correct: false, questionAdvanced: true });
  }, [buildCutDepthMessage, state.scenario, t]);

  useGameTimer({
    createTimeoutAction,
    dispatch,
    onTimeout: handleTimeout,
    roundKey: state.scenario,
    timeRemaining: state.timeRemaining,
    timerSettings,
  });

  const submitAnswer = useCallback(
    (userAnswer: number) => {
      const cutDepth = getCurrentCutDepth(state.scenario);
      const isCorrect = userAnswer === cutDepth;

      if (isCorrect) {
        notifications.show({
          autoClose: NOTIFICATION_CLOSE_TIMEOUT,
          color: "green",
          message: buildCutDepthMessage(state.scenario),
          title: t("acaan.correctTitle"),
        });
        dispatch({
          payload: {
            newScenario: generateAcaanScenario(stackOrderRef.current),
          },
          type: "CORRECT_ANSWER",
        });
        eventBus.emit.ACAAN_ANSWER({
          correct: true,
          stackName: stackNameRef.current,
        });
        onAnswerRef.current?.({ correct: true, questionAdvanced: true });
      } else {
        notifications.show({
          autoClose: NOTIFICATION_CLOSE_TIMEOUT,
          color: "red",
          message: t("acaan.wrongMessage"),
          title: t("acaan.wrongTitle"),
        });
        dispatch({ type: "WRONG_ANSWER" });
        eventBus.emit.ACAAN_ANSWER({
          correct: false,
          stackName: stackNameRef.current,
        });
        onAnswerRef.current?.({ correct: false, questionAdvanced: false });
      }
    },
    [state.scenario, buildCutDepthMessage, t]
  );

  const revealAnswer = useCallback(() => {
    notifications.show({
      autoClose: NOTIFICATION_CLOSE_TIMEOUT,
      color: "yellow",
      message: buildCutDepthMessage(state.scenario),
      title: t("acaan.revealTitle"),
    });

    dispatch({
      payload: { newScenario: generateAcaanScenario(stackOrderRef.current) },
      type: "REVEAL_ANSWER",
    });
    analytics.trackFeatureUsed("Reveal Answer - ACAAN");
    eventBus.emit.ACAAN_ANSWER({
      correct: false,
      stackName: stackNameRef.current,
    });
    onAnswerRef.current?.({ correct: false, questionAdvanced: true });
  }, [buildCutDepthMessage, state.scenario, t]);

  return {
    revealAnswer,
    scenario: state.scenario,
    score: { fails: state.fails, successes: state.successes },
    submitAnswer,
    timeRemaining: state.timeRemaining,
    timerDuration: state.timerDuration,
  };
};
