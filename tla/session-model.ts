/**
 * Hand-written model of one training page's session, shared by the
 * `session-*.tla.ts` files. TLA-ts cannot run React or `localStorage`, so each
 * function below restates one path of `useSession`, `useSessionAutoSave`,
 * `resetApp` or `saveRecord` and names it: change it with that code.
 * `meetsMinimumSaveThreshold` is the real one.
 *
 * Left out: scope, variants, streaks, right/wrong, the 500-record history cap
 * and the breadcrumb. React effects run in the same step as the event that
 * queued them.
 */
import type { OnSaveFailure } from "../src/hooks/use-session";
import type { ActiveSession, SessionPhase } from "../src/types/session";
import { meetsMinimumSaveThreshold } from "../src/utils/session-phase";

export type Deck = "aronson" | "mnemonica";
export type Session = { id: number; deck: Deck; questions: number };
type Totals = { sessions: number; questions: number };

export type Model = {
  phase: SessionPhase["phase"];
  session: Session | null;
  /** `finalizedIdsRef` */
  finalized: readonly number[];
  /** `checkpointsRef`: the last checkpoint of the running session */
  checkpoint: Session | null;
  page: "visible" | "hidden" | "bfcache";
  selected: Deck;
  storageFull: boolean;
  /** localStorage: session history */
  history: readonly Session[];
  /** localStorage: all-time stats */
  stats: Readonly<Record<Deck, Totals>>;
};

/** Enough for the 3-question minimum, one answer after a pause, and one spare. */
const MAX_QUESTIONS = 5;

const NO_TOTALS: Totals = { questions: 0, sessions: 0 };
const EMPTY_STATS = { aronson: NO_TOTALS, mnemonica: NO_TOTALS };

/** `autoStart` opens a session as soon as the page mounts. */
export const openPage = (id: number): Model => ({
  checkpoint: null,
  finalized: [],
  history: [],
  page: "visible",
  phase: "active",
  selected: "mnemonica",
  session: { deck: "mnemonica", id, questions: 0 },
  stats: EMPTY_STATS,
  storageFull: false,
});

const isWorthSaving = (session: Session): boolean => {
  const active: ActiveSession = {
    bestStreak: 0,
    config: { type: "open" },
    currentStreak: 0,
    fails: 0,
    id: String(session.id),
    mode: "acaan",
    questionsCompleted: session.questions,
    stackKey: session.deck,
    startedAt: "",
    successes: session.questions,
    timed: false,
  };
  return meetsMinimumSaveThreshold(active);
};

/** `saveRecord`: upsert by id, then add only what changed since `checkpoint`. */
const saveRecord = (m: Model, session: Session): Model => {
  const before = m.stats[session.deck];
  const counted = m.checkpoint;
  return {
    ...m,
    history: [session, ...m.history.filter((r) => r.id !== session.id)],
    stats: {
      ...m.stats,
      [session.deck]: {
        questions:
          before.questions + session.questions - (counted?.questions ?? 0),
        sessions: before.sessions + (counted === null ? 1 : 0),
      },
    },
  };
};

/** `tryFinalizeSession`, behind the threshold check every caller makes. */
const tryFinalize = (m: Model): Model => {
  const { session } = m;
  if (
    m.phase !== "active" ||
    session === null ||
    !isWorthSaving(session) ||
    m.finalized.includes(session.id) ||
    m.storageFull
  ) {
    return m;
  }
  return {
    ...saveRecord(m, session),
    checkpoint: null,
    finalized: [...m.finalized, session.id],
  };
};

/** `handleAnswer` with `questionAdvanced: true`. */
export const answer = (m: Model): Model =>
  m.page !== "visible" ||
  m.phase !== "active" ||
  m.session === null ||
  m.session.questions >= MAX_QUESTIONS
    ? m
    : { ...m, session: { ...m.session, questions: m.session.questions + 1 } };

/**
 * The flush effect: an already finalized id returns early. A failed save stays
 * active, unless the request said to end the session (`onFailure: "end"`).
 */
const flush = (m: Model, session: Session, onFailure: OnSaveFailure): Model => {
  if (m.finalized.includes(session.id)) {
    return m;
  }
  if (!m.storageFull) {
    return { ...tryFinalize(m), phase: "summary" };
  }
  return onFailure === "end"
    ? {
        ...m,
        finalized: [...m.finalized, session.id],
        phase: "idle",
        session: null,
      }
    : m;
};

const stopWith = (m: Model, onFailure: OnSaveFailure): Model => {
  if (m.page !== "visible" || m.phase !== "active" || m.session === null) {
    return m;
  }
  return isWorthSaving(m.session)
    ? flush(m, m.session, onFailure)
    : { ...m, phase: "idle", session: null };
};

/** `stopSession`, then the flush effect. */
export const stop = (m: Model): Model => stopWith(m, "stay-active");

/** `trySaveCheckpoint`, from `visibilitychange` or a `pagehide` entering bfcache. */
const saveCheckpoint = (m: Model): Model => {
  const { session } = m;
  if (
    m.phase !== "active" ||
    session === null ||
    !isWorthSaving(session) ||
    m.finalized.includes(session.id) ||
    m.storageFull
  ) {
    return m;
  }
  return { ...saveRecord(m, session), checkpoint: session };
};

export const hide = (m: Model): Model =>
  m.page === "visible" ? { ...saveCheckpoint(m), page: "hidden" } : m;

export const show = (m: Model): Model =>
  m.page === "hidden" ? { ...m, page: "visible" } : m;

/** `beforeunload` (no save), then `pagehide` with `persisted: true`. */
export const leaveIntoBfcache = (m: Model): Model =>
  m.page === "visible" ? { ...saveCheckpoint(m), page: "bfcache" } : m;

/** A real close: `pagehide` with `persisted: false` finalizes. */
export const closeTab = (m: Model): Model => ({
  ...tryFinalize(m),
  phase: "idle",
  session: null,
});

/** Back or Forward: the frozen page resumes with the same React state and refs. */
export const returnFromBfcache = (m: Model): Model =>
  m.page === "bfcache" ? { ...m, page: "visible" } : m;

/** `useSessionAutoSave`'s stack-change effect, then the flush effect. */
export const selectDeck = (m: Model, deck: Deck): Model => {
  if (m.page !== "visible" || m.selected === deck) {
    return m;
  }
  return stopWith({ ...m, selected: deck }, "end");
};

/** `localStorage.clear()`: the in-memory checkpoint stays until `discardSession`. */
const clearStorage = (m: Model): Model => ({
  ...m,
  history: [],
  stats: EMPTY_STATS,
});

/** `discardSession`. The page sees the session until it next renders. */
export const hearReset = (m: Model): Model => ({
  ...m,
  checkpoint: null,
  finalized: m.session === null ? m.finalized : [...m.finalized, m.session.id],
});

/**
 * A save after the reset, made while the page still sees the session as
 * active: the reload's `pagehide` in this tab, or the unmount cleanup when
 * `RequireStack` drops the page in another one.
 */
const saveAfterReset = (m: Model): Model => ({
  ...tryFinalize(m),
  phase: "idle",
  session: null,
});

/** `resetApp`: `announceAppReset`, `localStorage.clear()`, then the reload. */
export const resetInThisTab = (m: Model): Model =>
  saveAfterReset(clearStorage(hearReset(m)));

/** Another tab's `localStorage.clear()`, before this tab's listeners run. */
export const clearInOtherTab = clearStorage;

/** The unmount cleanup when `RequireStack` drops the page. */
export const unmountAfterClear = saveAfterReset;

/** All-time stats and history describe the same sessions. */
export const statsMatchHistory = (m: Model): boolean =>
  (["aronson", "mnemonica"] as const).every((deck) => {
    const records = m.history.filter((r) => r.deck === deck);
    const questions = records.reduce((sum, r) => sum + r.questions, 0);
    return (
      m.stats[deck].sessions === records.length &&
      m.stats[deck].questions === questions
    );
  });
