import { timerReducerCases } from "../../hooks/use-game-timer";
import type { BaseResetGameAction } from "../../types/reset-game-action";
import type { Stack } from "../../types/stacks";
import type { AcaanScenario } from "../../utils/acaan-scenario";
import {
  calculateCutDepth,
  generateAcaanScenario,
} from "../../utils/acaan-scenario";

export interface GameState {
  fails: number;
  scenario: AcaanScenario;
  successes: number;
  timeRemaining: number;
  timerDuration: number;
}

interface AdvancePayload {
  newScenario: AcaanScenario;
}

interface TimeoutAction {
  payload: AdvancePayload;
  type: "TIMEOUT";
}

interface AcaanResetAction {
  payload: BaseResetGameAction;
  type: "RESET_GAME";
}

export type GameAction =
  | { type: "CORRECT_ANSWER"; payload: AdvancePayload }
  | { type: "WRONG_ANSWER" }
  | TimeoutAction
  | { type: "REVEAL_ANSWER"; payload: AdvancePayload }
  | { type: "TICK" }
  | { type: "RESET_TIMER"; payload: { duration: number } }
  | AcaanResetAction;

export const getCurrentCutDepth = (scenario: AcaanScenario): number =>
  calculateCutDepth(scenario.cardPosition, scenario.targetPosition);

export const formatCutDepth = (
  cutDepth: number,
  cutDepthZeroLabel: string
): string => (cutDepth === 0 ? cutDepthZeroLabel : String(cutDepth));

export const createInitialState = (
  stackOrder: Stack,
  timerDuration: number
): GameState => ({
  fails: 0,
  scenario: generateAcaanScenario(stackOrder),
  successes: 0,
  timeRemaining: timerDuration,
  timerDuration,
});

export const gameReducer = (
  state: GameState,
  action: GameAction
): GameState => {
  switch (action.type) {
    case "CORRECT_ANSWER":
      return {
        ...state,
        scenario: action.payload.newScenario,
        successes: state.successes + 1,
        timeRemaining: state.timerDuration,
      };
    // Retry until correct, as in flashcard mode: no timer reset, same scenario.
    case "WRONG_ANSWER":
      return {
        ...state,
        fails: state.fails + 1,
      };
    case "TIMEOUT":
    case "REVEAL_ANSWER":
      return {
        ...state,
        fails: state.fails + 1,
        scenario: action.payload.newScenario,
        timeRemaining: state.timerDuration,
      };
    case "TICK":
      return timerReducerCases.TICK(state);
    case "RESET_TIMER":
      return timerReducerCases.RESET_TIMER(state, action.payload.duration);
    case "RESET_GAME":
      return createInitialState(
        action.payload.stackOrder,
        action.payload.timerDuration
      );
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
};
