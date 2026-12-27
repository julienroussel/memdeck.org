import type { Mock } from "vitest";
import { vi } from "vitest";
import type { UseLocalDbSetOptions, useLocalDb } from "../utils/localstorage";

/** Mirrors `probedSetValue`: on a failed write, neither state nor `onSuccess` runs. */
export const createGatedSetterMock = <T>(
  shouldSucceed: () => boolean,
  onSuccessAssign?: (value: T) => void
): Mock<(value: T, options?: UseLocalDbSetOptions) => void> =>
  vi.fn((value: T, options?: UseLocalDbSetOptions) => {
    if (shouldSucceed()) {
      onSuccessAssign?.(value);
      options?.onSuccess?.();
    }
  });

interface LocalDbEntry {
  read: <T>(validate: (value: unknown) => value is T, fallback: T) => T;
  write: (value: unknown, options?: UseLocalDbSetOptions) => void;
}

/** Values cross the generic `useLocalDb<T>` boundary only through `guard`. */
export const localDbEntry = <S>(
  guard: (value: unknown) => value is S,
  setter: (value: S, options?: UseLocalDbSetOptions) => void,
  current: () => S
): LocalDbEntry => ({
  read: <T>(validate: (value: unknown) => value is T, fallback: T): T => {
    const value = current();
    return validate(value) ? value : fallback;
  },
  write: (value: unknown, options?: UseLocalDbSetOptions): void => {
    if (!guard(value)) {
      throw new Error("useLocalDb mock: the entry's guard rejected the write");
    }
    setter(value, options);
  },
});

export const mockLocalDbByKey =
  (entries: Readonly<Record<string, LocalDbEntry>>): typeof useLocalDb =>
  <T>(
    key: string,
    defaultValue: T,
    validate: (value: unknown) => value is T
  ): [
    T,
    (value: T | ((prevState: T) => T), options?: UseLocalDbSetOptions) => void,
    () => void,
  ] => {
    const entry = entries[key];
    if (!entry) {
      throw new Error(`Unexpected useLocalDb key: ${key}`);
    }
    return [entry.read(validate, defaultValue), entry.write, vi.fn()];
  };
