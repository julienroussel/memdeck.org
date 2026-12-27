import type { DistanceConvention, DistanceMode } from "../types/distance";
import type { FlashcardMode, NeighborDirection } from "../types/flashcard";
import type { SessionConfig, TrainingMode } from "../types/session";
import type { SpotCheckMode } from "../types/spot-check";

// Events here are e2e-observable through `window.__memdeckEventBus`; direct
// `analytics.*` calls are not. Route an event here when an e2e test must see it.
type AnalyticsEvents = {
  STACK_SELECTED: { stackName: string };
  FLASHCARD_ANSWER: { correct: boolean; stackName: string };
  FLASHCARD_MODE_CHANGED: { mode: FlashcardMode };
  NEIGHBOR_DIRECTION_CHANGED: { direction: NeighborDirection };
  ACAAN_ANSWER: { correct: boolean; stackName: string };
  SPOT_CHECK_ANSWER: { correct: boolean; stackName: string };
  SPOT_CHECK_MODE_CHANGED: { mode: SpotCheckMode };
  DISTANCE_ANSWER: { correct: boolean; stackName: string };
  DISTANCE_MODE_CHANGED: { mode: DistanceMode };
  DISTANCE_CONVENTION_CHANGED: { convention: DistanceConvention };
  SESSION_STARTED: {
    mode: TrainingMode;
    config: SessionConfig;
    /** Number of positions the questions are drawn from (52 without a range): the focus list's size when `focused`. */
    rangeSize: number;
    /** A Flashcard focus list replaced the stack range. */
    focused: boolean;
  };
  SESSION_COMPLETED: {
    mode: TrainingMode;
    accuracy: number;
    questionsCompleted: number;
    saved: boolean;
  };
  STACK_LIMITS_CHANGED: {
    start: number;
    end: number;
    rangeSize: number;
    stackName: string;
  };
};

type Listener<T> = (payload: T) => void;

type EventBus<TEvents extends Record<string, unknown>> = {
  emit: { [K in keyof TEvents]: (payload: TEvents[K]) => void };
  subscribe: {
    [K in keyof TEvents]: (listener: Listener<TEvents[K]>) => () => void;
  };
};

function createEventBus<TEvents extends Record<string, unknown>>(
  eventNames: readonly [keyof TEvents, ...(keyof TEvents)[]]
): EventBus<TEvents> {
  const emit: Record<string, unknown> = Object.create(null);
  const subscribe: Record<string, unknown> = Object.create(null);

  for (const name of eventNames) {
    const listeners = new Set<Listener<TEvents[typeof name]>>();
    const key = String(name);

    emit[key] = (payload: TEvents[typeof name]) => {
      for (const listener of listeners) {
        try {
          listener(payload);
        } catch (error) {
          // A throwing subscriber (e.g. an ad-blocker shimming gtag) must not stop
          // the others or reach UI handlers. No analytics.trackError here:
          // analytics is itself a listener, so it risks recursion.
          console.error(`[eventBus] listener for ${key} threw:`, error);
          if (import.meta.env.DEV) {
            // Rethrown asynchronously so DevTools sees it without stopping the loop.
            queueMicrotask(() => {
              throw error;
            });
          }
        }
      }
    };

    subscribe[key] = (listener: Listener<TEvents[typeof name]>) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    };
  }

  // `as` justified: the loop fills every key from eventNames, but TypeScript
  // cannot infer the mapped type from imperative construction.
  return { emit, subscribe } as EventBus<TEvents>;
}

/** Enforces that a readonly tuple contains every key of T (order-independent) */
function allEventNames<T extends Record<string, unknown>>() {
  return <const U extends readonly (keyof T)[]>(
    names: Exclude<keyof T, U[number]> extends never ? U : never
  ) => names;
}

const analyticsEventNames = allEventNames<AnalyticsEvents>()([
  "STACK_SELECTED",
  "FLASHCARD_ANSWER",
  "FLASHCARD_MODE_CHANGED",
  "NEIGHBOR_DIRECTION_CHANGED",
  "ACAAN_ANSWER",
  "SPOT_CHECK_ANSWER",
  "SPOT_CHECK_MODE_CHANGED",
  "DISTANCE_ANSWER",
  "DISTANCE_MODE_CHANGED",
  "DISTANCE_CONVENTION_CHANGED",
  "SESSION_STARTED",
  "SESSION_COMPLETED",
  "STACK_LIMITS_CHANGED",
]);

export const eventBus = createEventBus<AnalyticsEvents>(analyticsEventNames);
