/** Everyday use: answer, stop, switch tab and back, change stack. Passes. */
import type { Deck } from "./session-model";
import * as model from "./session-model";

let m = model.openPage(1);

export const answer = () => {
  m = model.answer(m);
};
export const stop = () => {
  m = model.stop(m);
};
export const hideTab = () => {
  m = model.hide(m);
};
export const showTab = () => {
  m = model.show(m);
};
export const selectDeck = (deck: Deck) => {
  m = model.selectDeck(m, deck);
};

export const statsMatchHistory = (): boolean => model.statsMatchHistory(m);
export const runningSessionCanStillBeSaved = (): boolean =>
  m.phase !== "active" ||
  m.session === null ||
  !m.finalized.includes(m.session.id);
export const answersCountForTheSelectedDeck = (): boolean =>
  m.phase !== "active" || m.session === null || m.session.deck === m.selected;
