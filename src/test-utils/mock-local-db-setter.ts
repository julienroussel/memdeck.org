import type { Mock } from "vitest";
import { vi } from "vitest";
import type { UseLocalDbSetOptions } from "../utils/localstorage";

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
