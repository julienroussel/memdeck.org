/** "Reset everything" (`resetApp`) pressed while a session is running. */
import * as model from "./session-model";

let m = model.openPage(1);
let resetDone = false;

export const answer = () => {
  if (!resetDone) {
    m = model.answer(m);
  }
};
export const hideTab = () => {
  if (!resetDone) {
    m = model.hide(m);
  }
};
export const showTab = () => {
  if (!resetDone) {
    m = model.show(m);
  }
};
export const resetInThisTab = () => {
  if (m.page === "visible" && !resetDone) {
    m = model.resetInThisTab(m);
    resetDone = true;
  }
};

export const resetLeavesNothingBehind = (): boolean =>
  !resetDone || m.history.length === 0;
export const statsMatchHistory = (): boolean => model.statsMatchHistory(m);
