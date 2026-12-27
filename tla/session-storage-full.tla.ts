/** Storage fills up, so a save fails, and the user changes stack. */
import type { Deck } from "./session-model";
import * as model from "./session-model";

let m = model.openPage(1);

export const answer = () => {
  m = model.answer(m);
};
export const stop = () => {
  m = model.stop(m);
};
export const selectDeck = (deck: Deck) => {
  m = model.selectDeck(m, deck);
};
export const storageFillsUp = () => {
  m = { ...m, storageFull: true };
};

export const statsMatchHistory = (): boolean => model.statsMatchHistory(m);
export const answersCountForTheSelectedDeck = (): boolean =>
  m.phase !== "active" || m.session === null || m.session.deck === m.selected;
