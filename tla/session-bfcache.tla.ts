/** The browser's Back/Forward cache brings a left page back with its state. */
import * as model from "./session-model";

let m = model.openPage(1);
let answersStopDidNotSave = 0;
let closedWith: model.Session | null = null;
let closed = false;

export const answer = () => {
  if (!closed) {
    m = model.answer(m);
  }
};
export const stop = () => {
  const asked = m.session;
  const wasActive = m.phase === "active" && m.page === "visible";
  m = model.stop(m);
  if (wasActive && asked !== null && m.phase === "active") {
    const saved = m.history.find((r) => r.id === asked.id)?.questions ?? 0;
    answersStopDidNotSave = asked.questions - saved;
  }
};
export const leavePage = () => {
  m = model.leaveIntoBfcache(m);
};
export const goBackToPage = () => {
  m = model.returnFromBfcache(m);
};
export const closeTab = () => {
  if (m.page === "visible" && !closed) {
    closedWith = m.phase === "active" ? m.session : null;
    m = model.closeTab(m);
    closed = true;
  }
};

export const stopSavesEveryAnswer = (): boolean => answersStopDidNotSave === 0;
/** No `beforeunload` save: a real close still saves the session. */
export const closedSessionIsOnDisk = (): boolean =>
  closedWith === null ||
  closedWith.questions < 3 ||
  m.history.some(
    (r) => r.id === closedWith?.id && r.questions === closedWith.questions
  );
export const statsMatchHistory = (): boolean => model.statsMatchHistory(m);
