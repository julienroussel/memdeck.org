/**
 * The question timer while the session summary is open. `useGameTimer` is
 * restated (a tick each second, a timeout at 0); the countdown is the real
 * `timerReducerCases`, and whether it runs is the real `pauseTimerSettings`,
 * which the pages apply through `usePausedTimerSettings`.
 */
import { timerReducerCases } from "../src/hooks/use-game-timer";
import type { SessionPhase } from "../src/types/session";
import type { TimerSettings } from "../src/types/timer";
import { pauseTimerSettings } from "../src/utils/timer";

const settings: TimerSettings = { duration: 5, enabled: true };

let timer = { timeRemaining: 5, timerDuration: 5 };
let phase: SessionPhase["phase"] = "active";
let timeoutsBehindSummary = 0;

/** The last question of a structured session is answered. */
export const finishSession = () => {
  if (phase === "active") {
    phase = "summary";
    timer = timerReducerCases.RESET_TIMER(timer, timer.timerDuration);
  }
};

/** "Done" closes the summary. */
export const dismissSummary = () => {
  if (phase === "summary") {
    phase = "idle";
  }
};

export const secondPasses = () => {
  const running = pauseTimerSettings(settings, phase === "summary").enabled;
  if (!running || timer.timeRemaining === 0) {
    return;
  }
  timer = timerReducerCases.TICK(timer);
  if (timer.timeRemaining === 0) {
    if (phase === "summary") {
      timeoutsBehindSummary += 1;
    }
    timer = timerReducerCases.RESET_TIMER(timer, timer.timerDuration);
  }
};

export const noQuestionTimesOutBehindTheSummary = (): boolean =>
  timeoutsBehindSummary === 0;
