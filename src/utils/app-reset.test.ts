import { afterEach, describe, expect, it, vi } from "vitest";
import {
  announceAppReset,
  forwardCrossTabReset,
  subscribeToAppReset,
} from "./app-reset";

describe("subscribeToAppReset", () => {
  let unsubscribe: () => void = () => undefined;

  const clearFromOtherTab = () =>
    new StorageEvent("storage", {
      key: null,
      storageArea: window.localStorage,
    });

  afterEach(() => {
    unsubscribe();
  });

  it("calls the listener when this tab announces a reset", () => {
    const onReset = vi.fn();
    unsubscribe = subscribeToAppReset(onReset);

    announceAppReset();

    expect(onReset).toHaveBeenCalledOnce();
    expect(onReset).toHaveBeenCalledWith("this-tab");
  });

  it("calls the listener once when another tab's clear is forwarded by several listeners", () => {
    const onReset = vi.fn();
    unsubscribe = subscribeToAppReset(onReset);
    const clear = clearFromOtherTab();

    forwardCrossTabReset(clear);
    forwardCrossTabReset(clear);

    expect(onReset).toHaveBeenCalledOnce();
    expect(onReset).toHaveBeenCalledWith("other-tab");
  });

  it("does not forward another tab writing or removing a single key", () => {
    const onReset = vi.fn();
    unsubscribe = subscribeToAppReset(onReset);

    forwardCrossTabReset(
      new StorageEvent("storage", {
        key: "memdeck-app-stack",
        storageArea: window.localStorage,
      })
    );

    expect(onReset).not.toHaveBeenCalled();
  });

  it("does not forward a sessionStorage clear", () => {
    const onReset = vi.fn();
    unsubscribe = subscribeToAppReset(onReset);

    window.dispatchEvent(
      new StorageEvent("storage", {
        key: null,
        storageArea: window.sessionStorage,
      })
    );

    expect(onReset).not.toHaveBeenCalled();
  });

  it("still hears another tab's clear, once, after an earlier subscriber unsubscribes", () => {
    const unsubscribeFirst = subscribeToAppReset(vi.fn());
    const onReset = vi.fn();
    unsubscribe = subscribeToAppReset(onReset);
    unsubscribeFirst();

    window.dispatchEvent(clearFromOtherTab());

    expect(onReset).toHaveBeenCalledOnce();
    expect(onReset).toHaveBeenCalledWith("other-tab");
  });

  it("stops calling the listener once unsubscribed", () => {
    const onReset = vi.fn();
    subscribeToAppReset(onReset)();

    announceAppReset();
    window.dispatchEvent(clearFromOtherTab());

    expect(onReset).not.toHaveBeenCalled();
  });
});
