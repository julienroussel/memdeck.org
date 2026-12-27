import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ALL_CARDS } from "../types/playingcard";
import { useCardImagePreload } from "./use-card-image-preload";

let createdImages: FakeImage[] = [];

class FakeImage {
  src = "";
  constructor() {
    createdImages.push(this);
  }
}

let capturedIdleCallback: (() => void) | null = null;

const requestIdleCallbackMock = vi.fn((callback: () => void): number => {
  capturedIdleCallback = callback;
  return 42;
});

const cancelIdleCallbackMock = vi.fn();

const stubIdleCallbacks = (): void => {
  vi.stubGlobal("requestIdleCallback", requestIdleCallbackMock);
  vi.stubGlobal("cancelIdleCallback", cancelIdleCallbackMock);
};

// `stubGlobal` first so `unstubAllGlobals` restores the native one, then delete:
// a stubbed `undefined` would still pass the hook's `in window` check.
const removeRequestIdleCallback = (): void => {
  vi.stubGlobal("requestIdleCallback", undefined);
  Reflect.deleteProperty(window, "requestIdleCallback");
};

// happy-dom has no `navigator.serviceWorker`; these install one per test.
const defineServiceWorker = (descriptor: PropertyDescriptor): void => {
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    ...descriptor,
  });
};

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  // Unmount before unstubbing so the effect cleanup still sees the stubbed globals.
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
  createdImages = [];
  capturedIdleCallback = null;
});

describe("useCardImagePreload", () => {
  it("preloads all 52 card images when the idle callback runs", () => {
    stubIdleCallbacks();
    vi.stubGlobal("Image", FakeImage);

    renderHook(() => useCardImagePreload());

    expect(requestIdleCallbackMock).toHaveBeenCalledTimes(1);
    expect(createdImages).toHaveLength(0);

    capturedIdleCallback?.();

    expect(createdImages).toHaveLength(52);
    expect(createdImages.map((img) => img.src)).toEqual(
      ALL_CARDS.map((card) => card.image)
    );
  });

  it("falls back to setTimeout when requestIdleCallback is unavailable", () => {
    removeRequestIdleCallback();
    vi.stubGlobal("Image", FakeImage);
    vi.useFakeTimers();

    renderHook(() => useCardImagePreload());

    expect(createdImages).toHaveLength(0);

    vi.advanceTimersByTime(1);

    expect(createdImages).toHaveLength(52);
    expect(createdImages.map((img) => img.src)).toEqual(
      ALL_CARDS.map((card) => card.image)
    );
  });

  it("cancels the pending idle callback on unmount before preload runs", () => {
    stubIdleCallbacks();
    vi.stubGlobal("Image", FakeImage);

    const { unmount } = renderHook(() => useCardImagePreload());
    unmount();

    expect(cancelIdleCallbackMock).toHaveBeenCalledWith(42);
    expect(createdImages).toHaveLength(0);
  });

  it("clears the pending timeout on unmount before preload runs", () => {
    removeRequestIdleCallback();
    vi.stubGlobal("Image", FakeImage);
    vi.useFakeTimers();

    const { unmount } = renderHook(() => useCardImagePreload());
    unmount();

    vi.advanceTimersByTime(10);

    expect(createdImages).toHaveLength(0);
  });

  describe("service worker gating", () => {
    const runPreload = (): void => {
      stubIdleCallbacks();
      vi.stubGlobal("Image", FakeImage);
      renderHook(() => useCardImagePreload());
      capturedIdleCallback?.();
    };

    it("skips the preload on a first visit, when the page is not SW-controlled", () => {
      defineServiceWorker({ value: { controller: null } });

      runPreload();

      expect(requestIdleCallbackMock).not.toHaveBeenCalled();
      expect(createdImages).toHaveLength(0);
    });

    it("preloads all 52 faces when the page is SW-controlled (served from the precache)", () => {
      defineServiceWorker({ value: { controller: {} } });

      runPreload();

      expect(createdImages).toHaveLength(52);
    });

    it("preloads all 52 faces when service workers are unsupported", () => {
      defineServiceWorker({ value: undefined });

      runPreload();

      expect(createdImages).toHaveLength(52);
    });

    it("preloads all 52 faces when accessing navigator.serviceWorker throws", () => {
      defineServiceWorker({
        get: () => {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      });

      runPreload();

      expect(createdImages).toHaveLength(52);
    });
  });
});
