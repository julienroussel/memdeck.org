/**
 * `changeLanguage` when a second language is picked while the first one's
 * chunk is still loading, and the picker's `.then`. One action per part
 * between its `await`s.
 */
import type { changeLanguage } from "../src/i18n/language";

type Language = "de" | "fr";
interface Call {
  id: 1 | 2;
  language: Language;
  state: "loading" | "switching" | "settled";
}
type Change = Awaited<ReturnType<typeof changeLanguage>>;

let calls: readonly Call[] = [];
/** `document.documentElement.lang`, once a pick is applied. */
let shown: Language | null = null;
/** A failure reloaded the page or showed the error toast after a newer pick. */
let replacedFailureActedOn = false;
/** The picker sent "Language Changed" for a language not shown. */
let trackedUnshown = false;
/** The pick `changeLanguageCallId` names: the newest one. */
const newest = () => calls.length;

export const pick = (language: Language) => {
  if (calls.length < 2 && calls.every((c) => c.language !== language)) {
    const id = calls.length === 0 ? 1 : 2;
    calls = [...calls, { id, language, state: "loading" }];
  }
};

const callIn = (id: 1 | 2, state: Call["state"]) =>
  calls.find((c) => c.id === id && c.state === state);

const moveTo = (id: 1 | 2, state: Call["state"]) => {
  calls = calls.map((c) => (c.id === id ? { ...c, state } : c));
};

/** The picker's `.then`. */
const settle = (call: Call, change: Change) => {
  moveTo(call.id, "settled");
  if (change === "applied" && shown !== call.language) {
    trackedUnshown = true;
  }
};

/** The loader resolves: return if a newer pick replaced this one. */
export const chunkLoads = (id: 1 | 2) => {
  const call = callIn(id, "loading");
  if (call === undefined) {
    return;
  }
  if (id !== newest()) {
    settle(call, "superseded");
    return;
  }
  moveTo(id, "switching");
};

/** `i18n.changeLanguage` resolves: return if replaced, else apply the pick. */
export const switchFinishes = (id: 1 | 2) => {
  const call = callIn(id, "switching");
  if (call === undefined) {
    return;
  }
  if (id === newest()) {
    shown = call.language;
    settle(call, "applied");
  } else {
    settle(call, "superseded");
  }
};

/**
 * The `catch` block: return if a newer pick replaced this one, else
 * `reloadOnStaleChunk` or rethrow to the picker's toast.
 */
export const chunkFails = (id: 1 | 2) => {
  const call = callIn(id, "loading");
  if (call === undefined) {
    return;
  }
  if (id !== newest()) {
    settle(call, "superseded");
    return;
  }
  moveTo(id, "settled");
  // The failure acts now. A pick made later cannot undo that.
  if (calls.some((c) => c.id > id)) {
    replacedFailureActedOn = true;
  }
};

export const replacedChoiceIsIgnored = (): boolean => !replacedFailureActedOn;
export const onlyAnAppliedPickIsTracked = (): boolean => !trackedUnshown;
