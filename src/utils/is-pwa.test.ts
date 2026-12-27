import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPwa } from "./is-pwa";

const fakeMediaQueryList = (matches: boolean): MediaQueryList => ({
  addEventListener: () => undefined,
  addListener: () => undefined,
  dispatchEvent: () => false,
  matches,
  media: "(display-mode: standalone)",
  onchange: null,
  removeEventListener: () => undefined,
  removeListener: () => undefined,
});

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("isPwa", () => {
  it("returns false when not in standalone mode", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue(fakeMediaQueryList(false));
    expect(isPwa()).toBe(false);
  });

  it("returns true when display-mode is standalone", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue(fakeMediaQueryList(true));
    expect(isPwa()).toBe(true);
  });

  it("returns true when navigator.standalone is true (iOS)", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue(fakeMediaQueryList(false));
    Object.defineProperty(navigator, "standalone", {
      configurable: true,
      value: true,
    });
    expect(isPwa()).toBe(true);
    Object.defineProperty(navigator, "standalone", {
      configurable: true,
      value: undefined,
    });
  });
});
