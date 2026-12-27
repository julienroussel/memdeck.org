const APP_RESET_EVENT = "memdeck:app-reset";
const CROSS_TAB_RESET_EVENT = "memdeck:cross-tab-reset";
const forwarded = new WeakSet<StorageEvent>();

export type AppResetOrigin = "this-tab" | "other-tab";

/** Tells this tab that "Reset everything" is wiping storage, before it does. */
export const announceAppReset = (): void => {
  window.dispatchEvent(new Event(APP_RESET_EVENT));
};

/**
 * Passes on another tab's reset, which arrives as a `storage` event with a
 * null key (`localStorage.clear()`), once per event. A `storage` listener that
 * re-renders React on a clear must call it first: Chromium runs the render it
 * queues before the next listener, so a page could unmount and save its
 * session before a later listener heard of the reset.
 */
export const forwardCrossTabReset = (event: StorageEvent): void => {
  // A same-origin frame's sessionStorage.clear() also has a null key.
  if (
    event.key === null &&
    event.storageArea === window.localStorage &&
    !forwarded.has(event)
  ) {
    forwarded.add(event);
    window.dispatchEvent(new Event(CROSS_TAB_RESET_EVENT));
  }
};

/** Calls `onReset` when storage is wiped, in this tab or in another one. */
export const subscribeToAppReset = (
  onReset: (origin: AppResetOrigin) => void
): (() => void) => {
  const onThisTab = () => onReset("this-tab");
  const onOtherTab = () => onReset("other-tab");
  // Its own function per subscriber: the DOM keeps one listener per callback,
  // so a shared one would be removed for all by the first unsubscribe.
  const onStorage = (event: StorageEvent) => forwardCrossTabReset(event);
  window.addEventListener(APP_RESET_EVENT, onThisTab);
  window.addEventListener(CROSS_TAB_RESET_EVENT, onOtherTab);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(APP_RESET_EVENT, onThisTab);
    window.removeEventListener(CROSS_TAB_RESET_EVENT, onOtherTab);
    window.removeEventListener("storage", onStorage);
  };
};
