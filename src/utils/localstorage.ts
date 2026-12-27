import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { forwardCrossTabReset } from "./app-reset";
import {
  notifyLocalDbCorruption,
  reportLocalDbNotifyFailed,
} from "./localstorage-telemetry";

type StoredValueProbe<T> =
  | { status: "absent" }
  | { status: "valid"; value: T }
  | { status: "corrupt"; raw: unknown }
  | { status: "read-error"; error: unknown };

/**
 * `"corrupt"` covers read errors too: the user-facing message is the same, and
 * `reportLocalDbCorruption` keeps the distinction in telemetry.
 */
export type LocalDbStatus = "ready" | "corrupt";

/**
 * Use instead of `getStoredValue` when overwriting the key would destroy data
 * the user could still recover (e.g. session history).
 */
export const probeStoredValue = <T>(
  key: string,
  validate: (value: unknown) => value is T
): StoredValueProbe<T> => {
  try {
    // Not Mantine's `readLocalStorageValue`: it catches a throwing read and
    // returns the default, which would collapse "read-error" into "absent".
    const raw: unknown = deserializeWithSafeReviver(
      window.localStorage.getItem(key) ?? undefined
    );

    if (raw === undefined || raw === null) {
      return { status: "absent" };
    }

    if (!validate(raw)) {
      if (import.meta.env.DEV) {
        console.warn(`[localStorage] Validation failed for key "${key}":`, raw);
      }
      return { raw, status: "corrupt" };
    }

    return { status: "valid", value: raw };
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(`[localStorage] Failed to read key "${key}":`, error);
    }
    // A failed read may hide intact data, so it must not look like "absent".
    return { error, status: "read-error" };
  }
};

export const getStoredValue = <T>(
  key: string,
  defaultValue: T,
  validate: (value: unknown) => value is T
): T => {
  const probe = probeStoredValue(key, validate);
  return probe.status === "valid" ? probe.value : defaultValue;
};

export interface UseLocalDbSetOptions {
  onSuccess?: () => void;
}

export interface UseLocalDbOptions {
  onCorrupt?: (key: string, error: unknown) => void;
  onWriteFailed?: (key: string, error: unknown) => void;
}

type UseLocalDbSetter<T> = (
  value: T | ((prevState: T) => T),
  options?: UseLocalDbSetOptions
) => void;

// The native `storage` event only fires in other tabs, so same-tab instances
// on a key are told of a write through this one.
const LOCAL_STORAGE_EVENT = "memdeck-localstorage";

interface LocalStorageEventDetail {
  key: string;
}

const isLocalStorageEvent = (
  event: Event
): event is CustomEvent<LocalStorageEventDetail> => {
  if (!(event instanceof CustomEvent)) {
    return false;
  }
  const detail: unknown = event.detail;
  if (typeof detail !== "object" || detail === null) {
    return false;
  }
  if (!("key" in detail)) {
    return false;
  }
  return typeof detail.key === "string";
};

const readRawValue = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(`[localStorage] Read failed for key "${key}":`, error);
    }
    // Read errors collapse to "absent" here; callers that must tell them apart
    // use `probeStoredValue`.
    return null;
  }
};

// Prototype-pollution defence: a tampered blob's `__proto__`, `constructor` or
// `prototype` keys survive `JSON.parse` as own properties and re-attach to a
// real prototype once a consumer spreads the value. Returning `undefined`
// deletes the key.
const safeJsonReviver = (key: string, value: unknown): unknown => {
  if (key === "__proto__" || key === "constructor" || key === "prototype") {
    return;
  }
  return value;
};

// Malformed JSON returns the raw string (Mantine's semantics), so the
// validator rejects it and the probe reports "corrupt".
const deserializeWithSafeReviver = (value: string | undefined): unknown => {
  if (value === undefined) {
    return;
  }
  try {
    return JSON.parse(value, safeJsonReviver);
  } catch {
    return value;
  }
};

const parseRawValue = <T>(
  raw: string | null,
  validate: (value: unknown) => value is T
): StoredValueProbe<T> => {
  if (raw === null) {
    return { status: "absent" };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw, safeJsonReviver);
  } catch {
    // `probeStoredValue` differs: `deserializeWithSafeReviver` hands the
    // unparsed string to the validator, so the two agree only when the
    // validator rejects strings.
    return { raw, status: "corrupt" };
  }
  try {
    if (validate(parsed)) {
      return { status: "valid", value: parsed };
    }
    return { raw: parsed, status: "corrupt" };
  } catch (error) {
    return { error, status: "read-error" };
  }
};

const subscribeToKey = (key: string, onChange: () => void): (() => void) => {
  const onStorage = (event: StorageEvent): void => {
    forwardCrossTabReset(event);
    // A null key is another tab's `localStorage.clear()`, which wiped our key.
    if (event.key === null || event.key === key) {
      onChange();
    }
  };
  const onCustom = (event: Event): void => {
    if (isLocalStorageEvent(event) && event.detail.key === key) {
      onChange();
    }
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(LOCAL_STORAGE_EVENT, onCustom);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LOCAL_STORAGE_EVENT, onCustom);
  };
};

export const dispatchKeyChange = (key: string): void => {
  window.dispatchEvent(
    new CustomEvent<LocalStorageEventDetail>(LOCAL_STORAGE_EVENT, {
      detail: { key },
    })
  );
};

// Only consulted outside a browser: the prerender pass runs in a real one.
const getServerSnapshot = (): null => null;

// Carries its key, so after a `key` change the previous key's value is never
// served for the new one.
type LatestValidSlot<T> = { has: false } | { has: true; key: string; value: T };

// Carries its key, so a new key's first corrupt probe is not taken for a
// valid→corrupt transition.
type WasValidSlot = { wasValid: false } | { wasValid: true; key: string };

/**
 * Never writes on mount, so corrupt-but-recoverable data survives until the
 * consumer's setter runs (#639). The setter does overwrite a corrupt blob: that
 * is how single-value consumers recover, and consumers that cannot afford it
 * (`useStackLimits`) gate their own writes; never add a corrupt-lock here.
 *
 * `onCorrupt` fires when the stored value fails or throws in `validate`, not on
 * a storage read error (use `probeStoredValue` to see those).
 *
 * When another tab writes a corrupt value, `value` and a functional setter's
 * `prev` keep the last valid value rather than `defaultValue`, and a toast
 * fires on each valid→corrupt transition; corruption found on mount is silent.
 */
export const useLocalDb = <T>(
  key: string,
  defaultValue: T,
  validate: (value: unknown) => value is T,
  { onCorrupt, onWriteFailed }: UseLocalDbOptions = {}
): [T, UseLocalDbSetter<T>, () => void] => {
  // `getSnapshot` returns the raw string: `useSyncExternalStore` compares with
  // `Object.is`, so a parsed object would change on every call.
  const subscribe = useCallback(
    (onChange: () => void): (() => void) => subscribeToKey(key, onChange),
    [key]
  );
  const getSnapshot = useCallback(
    (): string | null => readRawValue(key),
    [key]
  );
  const rawValue = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const probe = useMemo<StoredValueProbe<T>>(
    () => parseRawValue(rawValue, validate),
    [rawValue, validate]
  );

  // Once per key: a 1 Hz timer page on a corrupt key would otherwise report on
  // every render.
  const reportedKeyRef = useRef<string | null>(null);

  const reportedWriteKeyRef = useRef<string | null>(null);

  const latestValidRef = useRef<LatestValidSlot<T>>({ has: false });

  const wasValidRef = useRef<WasValidSlot>({ wasValid: false });

  const onCorruptRef = useRef(onCorrupt);
  useEffect(() => {
    onCorruptRef.current = onCorrupt;
  }, [onCorrupt]);

  const onWriteFailedRef = useRef(onWriteFailed);
  useEffect(() => {
    onWriteFailedRef.current = onWriteFailed;
  }, [onWriteFailed]);

  useEffect(() => {
    if (reportedKeyRef.current === key) {
      return;
    }
    const cb = onCorruptRef.current;
    if (!cb) {
      return;
    }
    if (probe.status === "corrupt") {
      reportedKeyRef.current = key;
      cb(key, probe.raw);
    } else if (probe.status === "read-error") {
      reportedKeyRef.current = key;
      cb(key, probe.error);
    }
  }, [key, probe]);

  // Toasts on the valid→corrupt edge only: mount-time corruption and "absent"
  // (a cross-tab `clear()`) stay silent. Unlike `onCorrupt`, it fires again
  // after each recovery: telemetry reports once per key, the UI every drift.
  useEffect(() => {
    const wasValid =
      wasValidRef.current.wasValid && wasValidRef.current.key === key;
    const isValid = probe.status === "valid";
    wasValidRef.current = isValid
      ? { key, wasValid: true }
      : { wasValid: false };
    if (
      wasValid &&
      (probe.status === "corrupt" || probe.status === "read-error")
    ) {
      try {
        notifyLocalDbCorruption(key);
      } catch (notifyError) {
        reportLocalDbNotifyFailed(key, notifyError);
        if (import.meta.env.DEV) {
          console.warn(
            `[localStorage] notifyLocalDbCorruption threw for key "${key}":`,
            notifyError
          );
        }
      }
    }
  }, [key, probe]);

  const value = useMemo((): T => {
    if (probe.status === "valid") {
      latestValidRef.current = { has: true, key, value: probe.value };
      return probe.value;
    }
    if (probe.status === "absent") {
      return defaultValue;
    }
    if (latestValidRef.current.has && latestValidRef.current.key === key) {
      return latestValidRef.current.value;
    }
    return defaultValue;
  }, [probe, defaultValue, key]);

  const handleWriteSuccess = useCallback(
    (onSuccess: (() => void) | undefined): void => {
      reportedWriteKeyRef.current = null;
      try {
        onSuccess?.();
      } catch (callbackError) {
        if (import.meta.env.DEV) {
          console.warn(
            `[localStorage] onSuccess threw for key "${key}":`,
            callbackError
          );
        }
      }
    },
    [key]
  );

  const handleWriteFailure = useCallback(
    (error: unknown): void => {
      if (reportedWriteKeyRef.current !== key) {
        reportedWriteKeyRef.current = key;
        try {
          onWriteFailedRef.current?.(key, error);
        } catch (callbackError) {
          if (import.meta.env.DEV) {
            console.warn(
              `[localStorage] onWriteFailed threw for key "${key}":`,
              callbackError
            );
          }
        }
      }
      if (import.meta.env.DEV) {
        console.warn(`[localStorage] Write failed for key "${key}":`, error);
      }
    },
    [key]
  );

  const probedSetValue = useCallback<UseLocalDbSetter<T>>(
    (next, options): void => {
      const currentProbe = parseRawValue(readRawValue(key), validate);
      let prev: T;
      if (currentProbe.status === "valid") {
        prev = currentProbe.value;
      } else if (currentProbe.status === "absent") {
        prev = defaultValue;
      } else if (
        latestValidRef.current.has &&
        latestValidRef.current.key === key
      ) {
        prev = latestValidRef.current.value;
      } else {
        prev = defaultValue;
      }
      const resolved =
        typeof next === "function"
          ? // `as` justified: `typeof` cannot narrow `T | ((prev: T) => T)` when
            // T is unconstrained (T could be a function); the hook's
            // JSON-serializable contract rules that out.
            (next as (prev: T) => T)(prev)
          : next;

      // Only a failed `setItem` is a write failure. Folding a throw from
      // `dispatchKeyChange` (after the value persisted) into it would show a
      // false failure toast, skip `onSuccess` and latch the dedup, hiding the
      // next real failure; the cost is stale same-tab state until a re-render.
      try {
        window.localStorage.setItem(key, JSON.stringify(resolved));
      } catch (error) {
        handleWriteFailure(error);
        return;
      }
      try {
        dispatchKeyChange(key);
      } catch (dispatchError) {
        if (import.meta.env.DEV) {
          console.warn(
            `[localStorage] dispatchKeyChange threw for key "${key}":`,
            dispatchError
          );
        }
      }
      handleWriteSuccess(options?.onSuccess);
    },
    [key, validate, defaultValue, handleWriteSuccess, handleWriteFailure]
  );

  const removeValue = useCallback((): void => {
    try {
      window.localStorage.removeItem(key);
      dispatchKeyChange(key);
    } catch {
      // No caller acts on a remove failure.
    }
  }, [key]);

  return [value, probedSetValue, removeValue];
};
