/**
 * "Reset everything" (`resetApp`) pressed in another tab while this one trains.
 * Its `localStorage.clear()` reaches this tab as one `storage` event, which
 * runs two listeners in either order, and Chromium renders between them.
 */
import * as model from "./session-model";

let m = model.openPage(1);
let cleared = false;
let heard = false;
let storeListenerRan = false;
let resetListenerRan = false;

/** `forwardCrossTabReset`: once per event, to `discardSession`. */
const forward = () => {
  if (!heard) {
    m = model.hearReset(m);
    heard = true;
  }
};

export const answer = () => {
  if (!cleared) {
    m = model.answer(m);
  }
};
export const hideTab = () => {
  if (!cleared) {
    m = model.hide(m);
  }
};
export const showTab = () => {
  if (!cleared) {
    m = model.show(m);
  }
};
/** The user is in the other tab, so this one is hidden. */
export const resetInOtherTab = () => {
  if (m.page === "hidden" && !cleared) {
    m = model.clearInOtherTab(m);
    cleared = true;
  }
};
/** `useLocalDb`'s listener: forwards, then re-reads the stack, which unmounts the page. */
export const storeListener = () => {
  if (cleared && !storeListenerRan) {
    forward();
    m = model.unmountAfterClear(m);
    storeListenerRan = true;
  }
};
/** `subscribeToAppReset`'s own listener. */
export const resetListener = () => {
  if (cleared && !resetListenerRan) {
    forward();
    resetListenerRan = true;
  }
};

export const statsMatchHistory = (): boolean => model.statsMatchHistory(m);
export const resetLeavesNothingBehind = (): boolean =>
  !cleared || m.history.length === 0;
