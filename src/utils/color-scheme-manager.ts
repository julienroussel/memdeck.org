import type {
  MantineColorScheme,
  MantineColorSchemeManager,
} from "@mantine/core";
import { handleLocalDbWriteFailed } from "./localstorage-telemetry";

const isMantineColorScheme = (value: unknown): value is MantineColorScheme =>
  value === "auto" || value === "dark" || value === "light";

/**
 * Mantine's `localStorageColorSchemeManager`, but a failed `setItem` is reported
 * through `handleLocalDbWriteFailed` instead of swallowed. Create it once at
 * module scope: the failure latch lives in the closure, so a call per render
 * would re-fire analytics on each toggle.
 */
export const createColorSchemeManager = (
  key: string
): MantineColorSchemeManager => {
  let handleStorageEvent: ((event: StorageEvent) => void) | null = null;
  let hasReportedFailure = false;

  return {
    clear: () => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Not surfaced, as in `useLocalDb`'s `removeValue`: no caller acts on it.
      }
    },
    get: (defaultValue) => {
      try {
        const stored = window.localStorage.getItem(key);
        return isMantineColorScheme(stored) ? stored : defaultValue;
      } catch {
        return defaultValue;
      }
    },
    set: (value) => {
      try {
        window.localStorage.setItem(key, value);
        hasReportedFailure = false;
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn(`[localStorage] Write failed for key "${key}":`, error);
        }
        if (!hasReportedFailure) {
          hasReportedFailure = true;
          handleLocalDbWriteFailed(key, error);
        }
      }
    },
    subscribe: (onUpdate) => {
      if (handleStorageEvent) {
        window.removeEventListener("storage", handleStorageEvent);
      }
      handleStorageEvent = (event) => {
        if (
          event.storageArea === window.localStorage &&
          event.key === key &&
          isMantineColorScheme(event.newValue)
        ) {
          onUpdate(event.newValue);
        }
      };
      window.addEventListener("storage", handleStorageEvent);
    },
    unsubscribe: () => {
      if (handleStorageEvent) {
        window.removeEventListener("storage", handleStorageEvent);
        handleStorageEvent = null;
      }
    },
  };
};
