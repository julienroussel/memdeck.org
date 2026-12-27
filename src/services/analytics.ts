import { ReactGAImplementation } from "react-ga4";
import type { Metric } from "web-vitals";
import { onCLS, onINP, onLCP } from "web-vitals";
import type { DiscoverySurface } from "../types/discovery";
import type { DistanceConvention, DistanceMode } from "../types/distance";
import type { FlashcardMode, NeighborDirection } from "../types/flashcard";
import type { SessionConfig, TrainingMode } from "../types/session";
import type { SpotCheckMode } from "../types/spot-check";
import type { ShareResult } from "../utils/share";
import { eventBus } from "./event-bus";

const ReactGA = new ReactGAImplementation();

type ShareSource = "nav" | "nudge" | "about";

const TRACKING_ID = "G-36CZ6GEMKQ";
const PRODUCTION_HOSTNAME = "memdeck.org";

export const isAnalyticsHost = (): boolean =>
  window.location.hostname === PRODUCTION_HOSTNAME;

// Set by `initialize`, which only runs after consent. Until then every tracker
// is a no-op: react-ga4 would otherwise push pre-init calls onto
// `window.dataLayer`, and gtag.js replays that array once it loads.
let initialized = false;

const isEnabled = () => initialized && isAnalyticsHost();

const trackWebVital = ({ id, name, value }: Metric) => {
  // react-ga4 drops a `send` without a supported `hitType` ("Send command
  // doesn't exist"); "event" routes it to a gtag event.
  ReactGA.send({
    eventAction: name,
    eventCategory: "Web Vitals",
    eventLabel: id,
    eventValue: Math.round(name === "CLS" ? value * 1000 : value),
    hitType: "event",
    nonInteraction: true,
  });
};

// A session longer than its range (taken at session start) names the range, and
// a focus-list session always names the list size, so GA keeps them apart.
const formatSessionLabel = (
  mode: TrainingMode,
  config: SessionConfig,
  rangeSize: number,
  focused: boolean
): string => {
  if (focused) {
    const length =
      config.type === "open" ? "open" : `${config.totalQuestions}q`;
    return `${mode} (${length}, focus ${rangeSize})`;
  }
  if (config.type === "open") {
    return `${mode} (open)`;
  }
  return config.totalQuestions > rangeSize
    ? `${mode} (${config.totalQuestions}q, range ${rangeSize})`
    : `${mode} (${config.totalQuestions}q)`;
};

// eventBus already isolates throws; this only routes them to telemetry. The
// microtask lets the throwing stack unwind first, so no re-entry guard is needed
// while trackError emits nothing on the bus.
const safeListener =
  <T>(channel: string, fn: (payload: T) => void): ((payload: T) => void) =>
  (payload: T) => {
    try {
      fn(payload);
    } catch (error) {
      queueMicrotask(() =>
        analytics.trackError(
          error instanceof Error ? error : new Error(String(error)),
          `eventBus listener:${channel}`
        )
      );
    }
  };

const subscribeToEvents = () => {
  eventBus.subscribe.STACK_SELECTED(
    safeListener("STACK_SELECTED", ({ stackName }) => {
      analytics.trackStackSelected(stackName);
    })
  );

  eventBus.subscribe.FLASHCARD_ANSWER(
    safeListener("FLASHCARD_ANSWER", ({ correct, stackName }) => {
      analytics.trackFlashcardAnswer(correct, stackName);
    })
  );

  eventBus.subscribe.FLASHCARD_MODE_CHANGED(
    safeListener("FLASHCARD_MODE_CHANGED", ({ mode }) => {
      analytics.trackFlashcardModeChanged(mode);
    })
  );

  eventBus.subscribe.NEIGHBOR_DIRECTION_CHANGED(
    safeListener("NEIGHBOR_DIRECTION_CHANGED", ({ direction }) => {
      analytics.trackNeighborDirectionChanged(direction);
    })
  );

  eventBus.subscribe.ACAAN_ANSWER(
    safeListener("ACAAN_ANSWER", ({ correct, stackName }) => {
      analytics.trackAcaanAnswer(correct, stackName);
    })
  );

  eventBus.subscribe.SPOT_CHECK_ANSWER(
    safeListener("SPOT_CHECK_ANSWER", ({ correct, stackName }) => {
      analytics.trackSpotCheckAnswer(correct, stackName);
    })
  );

  eventBus.subscribe.SPOT_CHECK_MODE_CHANGED(
    safeListener("SPOT_CHECK_MODE_CHANGED", ({ mode }) => {
      analytics.trackSpotCheckModeChanged(mode);
    })
  );

  eventBus.subscribe.DISTANCE_ANSWER(
    safeListener("DISTANCE_ANSWER", ({ correct, stackName }) => {
      analytics.trackDistanceAnswer(correct, stackName);
    })
  );

  eventBus.subscribe.DISTANCE_MODE_CHANGED(
    safeListener("DISTANCE_MODE_CHANGED", ({ mode }) => {
      analytics.trackDistanceModeChanged(mode);
    })
  );

  eventBus.subscribe.DISTANCE_CONVENTION_CHANGED(
    safeListener("DISTANCE_CONVENTION_CHANGED", ({ convention }) => {
      analytics.trackDistanceConventionChanged(convention);
    })
  );

  eventBus.subscribe.SESSION_STARTED(
    safeListener("SESSION_STARTED", ({ mode, config, rangeSize, focused }) => {
      analytics.trackSessionStarted(mode, config, rangeSize, focused);
    })
  );

  eventBus.subscribe.SESSION_COMPLETED(
    safeListener("SESSION_COMPLETED", ({ mode, accuracy, saved }) => {
      analytics.trackSessionCompleted(mode, accuracy, saved);
    })
  );

  eventBus.subscribe.STACK_LIMITS_CHANGED(
    safeListener("STACK_LIMITS_CHANGED", ({ start, end, stackName }) => {
      analytics.trackEvent(
        "Settings",
        "Stack Range Changed",
        `${stackName} (${start}-${end})`
      );
    })
  );
};

// Collapses only known leak patterns and caps the length, so messages that
// match none stay readable in GA.
const ABSOLUTE_PATH_RE = /\/(?:Users|home|var|tmp|private|opt|etc|root)\/\S+/gu;
const ERROR_LABEL_MAX_LENGTH = 200;

export const scrubErrorMessage = (message: string): string => {
  // V8's JSON.parse SyntaxError appends a snippet of the unparsed input on a
  // new line, so only the first line is kept.
  const firstLine = message.split("\n", 1)[0] ?? "";
  // Build-machine layouts and user home directories must never reach GA.
  const stripped = firstLine.replace(ABSOLUTE_PATH_RE, "[path]");
  if (stripped.length <= ERROR_LABEL_MAX_LENGTH) {
    return stripped;
  }
  return stripped.slice(0, ERROR_LABEL_MAX_LENGTH);
};

export const analytics = {
  initialize: () => {
    if (!isAnalyticsHost()) {
      return;
    }
    ReactGA.initialize(TRACKING_ID);
    initialized = true;
    onCLS(trackWebVital);
    onINP(trackWebVital);
    onLCP(trackWebVital);
    subscribeToEvents();
  },

  trackAcaanAnswer: (correct: boolean, stackName: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: correct ? "Correct Answer" : "Wrong Answer",
      category: "ACAAN",
      label: stackName,
    });
  },

  trackDistanceAnswer: (correct: boolean, stackName: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: correct ? "Correct Answer" : "Wrong Answer",
      category: "Distance",
      label: stackName,
    });
  },

  trackDistanceConventionChanged: (convention: DistanceConvention) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Convention Changed",
      category: "Distance",
      label: convention,
    });
  },

  trackDistanceModeChanged: (mode: DistanceMode) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Mode Changed",
      category: "Distance",
      label: mode,
    });
  },

  trackError: (error: Error, componentStack?: string) => {
    if (!isEnabled()) {
      if (import.meta.env.DEV) {
        console.warn("[analytics.trackError]", componentStack, error);
      }
      return;
    }
    try {
      // Scrubbed even though most callers send controlled messages: a raw
      // `Error.message` can leak JSON.parse snippets and absolute paths.
      const scrubbedMessage = scrubErrorMessage(error.message);
      ReactGA.event({
        action: error.name,
        category: "Error",
        label: scrubbedMessage,
      });
      // GA4's `exception` event, sent through gtag directly: react-ga4's
      // `send({ hitType: "exception" })` is unsupported and drops the hit.
      ReactGA.gtag("event", "exception", {
        description: `${error.name}: ${scrubbedMessage}${componentStack ? ` | ${componentStack.slice(0, 100)}` : ""}`,
        fatal: false,
      });
    } catch {
      // Analytics MUST NOT break user-facing flows.
    }
  },

  trackEvent: (category: string, action: string, label?: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({ action, category, label });
  },

  trackFeatureSuggestionAccepted: (id: string, surface: DiscoverySurface) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Suggestion Accepted",
      category: "Feature Discovery",
      label: `${id}:${surface}`,
    });
  },

  trackFeatureSuggestionDismissed: (id: string, surface: DiscoverySurface) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Suggestion Dismissed",
      category: "Feature Discovery",
      label: `${id}:${surface}`,
    });
  },

  trackFeatureSuggestionShown: (id: string, surface: DiscoverySurface) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Suggestion Shown",
      category: "Feature Discovery",
      label: `${id}:${surface}`,
    });
  },

  trackFeatureUsed: (feature: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Used",
      category: "Feature",
      label: feature,
    });
  },

  trackFlashcardAnswer: (correct: boolean, stackName: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: correct ? "Correct Answer" : "Wrong Answer",
      category: "Flashcard",
      label: stackName,
    });
  },

  trackFlashcardModeChanged: (mode: FlashcardMode) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Mode Changed",
      category: "Flashcard",
      label: mode,
    });
  },

  trackNeighborDirectionChanged: (direction: NeighborDirection) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Neighbor Direction Changed",
      category: "Settings",
      label: direction,
    });
  },

  trackPageView: (path: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.send({ hitType: "pageview", page: path });
  },

  trackSessionCompleted: (
    mode: TrainingMode,
    accuracy: number,
    saved: boolean
  ) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: saved ? "Completed" : "Save Failed",
      category: "Session",
      label: mode,
      value: Math.round(accuracy * 100),
    });
  },

  trackSessionStarted: (
    mode: TrainingMode,
    config: SessionConfig,
    rangeSize: number,
    focused: boolean
  ) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Started",
      category: "Session",
      label: formatSessionLabel(mode, config, rangeSize, focused),
    });
  },

  trackShareClicked: (source: ShareSource, result: ShareResult) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Clicked",
      category: "Share",
      label: `${source}:${result}`,
    });
  },

  trackShareNudgeDismissed: () => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Nudge Dismissed",
      category: "Share",
    });
  },

  trackSpotCheckAnswer: (correct: boolean, stackName: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: correct ? "Correct Answer" : "Wrong Answer",
      category: "Spot Check",
      label: stackName,
    });
  },

  trackSpotCheckModeChanged: (mode: SpotCheckMode) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Mode Changed",
      category: "Spot Check",
      label: mode,
    });
  },

  trackStackSelected: (stackName: string) => {
    if (!isEnabled()) {
      return;
    }
    ReactGA.event({
      action: "Selected",
      category: "Stack",
      label: stackName,
    });
  },
};
