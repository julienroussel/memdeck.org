/**
 * The gap between queueing a finished session (`requestFinalization`) and the
 * flush effect that saves it, with `startSession` landing in between.
 */
interface Saved {
  id: 1 | 2;
}

let running: 1 | 2 | null = 1;
let pending: 1 | 2 | null = null;
let finalized: readonly (1 | 2)[] = [];
let history: readonly Saved[] = [];
let countedSessions = 0;

const save = (id: 1 | 2) => {
  if (finalized.includes(id)) {
    return;
  }
  history = [{ id }, ...history.filter((r) => r.id !== id)];
  countedSessions += 1;
  finalized = [...finalized, id];
};

/** The auto-finalize effect queues the session that reached its target. */
export const reachTarget = () => {
  if (running === 1 && pending === null && finalized.length === 0) {
    pending = 1;
  }
};

/** `startSession`: saves the running session, drops its queued save, then clears `finalizedIdsRef`. */
export const startSession = () => {
  if (running === 1) {
    save(1);
    pending = null;
    finalized = [];
    running = 2;
  }
};

export const flushEffect = () => {
  if (pending === null) {
    return;
  }
  const id = pending;
  pending = null;
  if (!finalized.includes(id)) {
    save(id);
    running = null;
  }
};

export const eachSessionIsCountedOnce = (): boolean =>
  countedSessions === history.length;
