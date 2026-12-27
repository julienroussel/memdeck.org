import type { TimerDuration, TimerSettings } from "../types/timer";
import { VALID_DURATIONS } from "../types/timer";
import { includes } from "./includes";

export const calculateTimerProgress = (
  timeRemaining: number,
  timerDuration: number
): number => (timerDuration > 0 ? (timeRemaining / timerDuration) * 100 : 0);

export type TimerColor = "blue" | "red" | "yellow";

export const getTimerColor = (
  timeRemaining: number,
  timerDuration: number
): TimerColor => {
  // Blue while the full duration remains, so a short timer does not start in warning.
  if (timerDuration > 0 && timeRemaining >= timerDuration) {
    return "blue";
  }
  if (timeRemaining <= 3) {
    return "red";
  }
  if (timeRemaining <= 5) {
    return "yellow";
  }
  return "blue";
};

export const TIMER_DURATION_OPTIONS: { label: string; value: string }[] =
  VALID_DURATIONS.map((d) => ({ label: `${d}s`, value: String(d) }));

export const isValidDuration = (value: number): value is TimerDuration =>
  includes(VALID_DURATIONS, value);

export const pauseTimerSettings = (
  settings: TimerSettings,
  paused: boolean
): TimerSettings => (paused ? { ...settings, enabled: false } : settings);
