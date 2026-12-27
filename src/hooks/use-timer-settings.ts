import { useCallback } from "react";
import type {
  ACAAN_TRAINER_TIMER_LSK,
  DISTANCE_TIMER_LSK,
  FLASHCARD_TIMER_LSK,
  SPOT_CHECK_TIMER_LSK,
} from "../constants";
import type { TimerDuration, TimerSettings } from "../types/timer";
import type { UseLocalDbSetOptions } from "../utils/localstorage";
import { useLocalDb } from "../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../utils/localstorage-telemetry";
import { isValidDuration } from "../utils/timer";

const DEFAULT_TIMER_SETTINGS: TimerSettings = {
  duration: 15,
  enabled: false,
};

const isTimerDuration = (value: unknown): value is TimerDuration =>
  typeof value === "number" && isValidDuration(value);

export const isTimerSettings = (value: unknown): value is TimerSettings =>
  typeof value === "object" &&
  value !== null &&
  "enabled" in value &&
  typeof value.enabled === "boolean" &&
  "duration" in value &&
  isTimerDuration(value.duration);

export interface UseTimerSettingsResult {
  setTimerDuration: (duration: TimerDuration) => void;
  setTimerEnabled: (enabled: boolean, options?: UseLocalDbSetOptions) => void;
  timerSettings: TimerSettings;
}

type TimerStorageKey =
  | typeof FLASHCARD_TIMER_LSK
  | typeof ACAAN_TRAINER_TIMER_LSK
  | typeof SPOT_CHECK_TIMER_LSK
  | typeof DISTANCE_TIMER_LSK;

export const useTimerSettings = (
  storageKey: TimerStorageKey
): UseTimerSettingsResult => {
  // Low-stakes value, so a corrupt one is left for the next write to overwrite
  // (unlike useStackLimits, which locks writes).
  const [timerSettings, setTimerSettings] = useLocalDb<TimerSettings>(
    storageKey,
    DEFAULT_TIMER_SETTINGS,
    isTimerSettings,
    {
      onCorrupt: reportLocalDbCorruption,
      onWriteFailed: handleLocalDbWriteFailed,
    }
  );

  const setTimerEnabled = useCallback(
    (enabled: boolean, options?: UseLocalDbSetOptions): void => {
      setTimerSettings(
        (prev) => ({
          ...prev,
          enabled,
        }),
        options
      );
    },
    [setTimerSettings]
  );

  const setTimerDuration = useCallback(
    (duration: TimerDuration): void => {
      setTimerSettings((prev) => ({
        ...prev,
        duration,
      }));
    },
    [setTimerSettings]
  );

  return { setTimerDuration, setTimerEnabled, timerSettings };
};
