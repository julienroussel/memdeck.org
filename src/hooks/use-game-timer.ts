import { useEffect, useMemo, useRef } from "react";
import type { TimerSettings } from "../types/timer";
import { pauseTimerSettings } from "../utils/timer";

type TimerAction =
  { type: "TICK" } | { type: "RESET_TIMER"; payload: { duration: number } };

interface UseGameTimerOptions<TTimeoutAction extends { type: string }> {
  createTimeoutAction: () => TTimeoutAction;
  dispatch: (action: TimerAction | TTimeoutAction) => void;
  onTimeout?: () => void;
  /**
   * One stable object per question: a new one restarts the tick even when
   * `timeRemaining` is unchanged, and one rebuilt every render freezes it.
   */
  roundKey: object;
  timeRemaining: number;
  timerSettings: TimerSettings;
}

export const useGameTimer = <TTimeoutAction extends { type: string }>({
  timerSettings,
  timeRemaining,
  roundKey,
  dispatch,
  createTimeoutAction,
  onTimeout,
}: UseGameTimerOptions<TTimeoutAction>): void => {
  // Kept out of the timeout effect's deps; synced in an effect declared before it.
  const createTimeoutActionRef = useRef(createTimeoutAction);
  const onTimeoutRef = useRef(onTimeout);
  useEffect(() => {
    createTimeoutActionRef.current = createTimeoutAction;
    onTimeoutRef.current = onTimeout;
  }, [createTimeoutAction, onTimeout]);

  useEffect(() => {
    dispatch({
      payload: { duration: timerSettings.duration },
      type: "RESET_TIMER",
    });
  }, [timerSettings.duration, dispatch]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: roundKey and duration restart the tick on a new question or a duration change, even when timeRemaining resets to the value it already had
  useEffect(() => {
    if (!timerSettings.enabled || timeRemaining <= 0) {
      return;
    }

    const timeout = setTimeout(() => {
      dispatch({ type: "TICK" });
    }, 1000);

    return () => clearTimeout(timeout);
  }, [
    timerSettings.enabled,
    timerSettings.duration,
    timeRemaining,
    roundKey,
    dispatch,
  ]);

  useEffect(() => {
    if (!timerSettings.enabled || timeRemaining > 0) {
      return;
    }

    onTimeoutRef.current?.();
    dispatch(createTimeoutActionRef.current());
  }, [timerSettings.enabled, timeRemaining, dispatch]);
};

// Memoized: a fresh object each render would restart the effects keyed on it.
export const usePausedTimerSettings = (
  timerSettings: TimerSettings,
  paused: boolean
): TimerSettings =>
  useMemo(
    () => pauseTimerSettings(timerSettings, paused),
    [timerSettings, paused]
  );

export const timerReducerCases = {
  RESET_TIMER: <
    TState extends { timeRemaining: number; timerDuration: number },
  >(
    state: TState,
    duration: number
  ): TState => ({
    ...state,
    timeRemaining: duration,
    timerDuration: duration,
  }),
  TICK: <TState extends { timeRemaining: number }>(state: TState): TState => ({
    ...state,
    timeRemaining: Math.max(0, state.timeRemaining - 1),
  }),
};
