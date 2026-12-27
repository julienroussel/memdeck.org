import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "../../test-utils";
import { makeSummary } from "../../test-utils/session-factories";
import type { SessionPhase } from "../../types/session";
import { createDeckPosition, stacks } from "../../types/stacks";

interface CapturedTimerOpts {
  timeRemaining: number;
  timerSettings: { enabled: boolean; duration: number };
}
let capturedTimerCalls: CapturedTimerOpts[] = [];
let mockPhase: "idle" | "summary" = "idle";

vi.mock("../../hooks/use-game-timer", async (importOriginal) => ({
  timerReducerCases: {
    RESET_TIMER: (
      s: { timeRemaining: number; timerDuration: number },
      duration: number
    ) => ({ ...s, timeRemaining: duration, timerDuration: duration }),
    TICK: (s: { timeRemaining: number }) => ({
      ...s,
      timeRemaining: Math.max(0, s.timeRemaining - 1),
    }),
  },
  useGameTimer: vi.fn((opts: CapturedTimerOpts) => {
    capturedTimerCalls.push(opts);
  }),
  usePausedTimerSettings: (
    await importOriginal<typeof import("../../hooks/use-game-timer")>()
  ).usePausedTimerSettings,
}));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

vi.mock("../../services/event-bus", () => ({
  eventBus: {
    emit: {
      DISTANCE_ANSWER: vi.fn(),
      DISTANCE_CONVENTION_CHANGED: vi.fn(),
      DISTANCE_MODE_CHANGED: vi.fn(),
    },
  },
}));

vi.mock("../../services/analytics", () => ({
  analytics: {
    trackEvent: vi.fn(),
    trackFeatureUsed: vi.fn(),
  },
}));

vi.mock("../../hooks/use-document-meta", () => ({
  useDocumentMeta: vi.fn(),
}));

vi.mock("../../hooks/use-selected-stack", () => ({
  useRequiredStack: () => ({
    stack: stacks.mnemonica,
    stackKey: "mnemonica",
    stackName: stacks.mnemonica.name,
    stackOrder: stacks.mnemonica.order,
  }),
}));

const RANGE_TOO_SMALL_REGEX = /range too small/iu;

const tooSmallLimits = {
  end: createDeckPosition(3),
  start: createDeckPosition(1),
};

const validLimits = {
  end: createDeckPosition(20),
  start: createDeckPosition(1),
};

interface StackLimitsResult {
  isFullDeck: boolean;
  limits: typeof tooSmallLimits;
  rangeSize: number;
  setLimits: ReturnType<typeof vi.fn>;
}

const mockUseStackLimits = vi.fn<() => StackLimitsResult>();

vi.mock("../../hooks/use-stack-limits", () => ({
  useStackLimits: () => mockUseStackLimits(),
}));

vi.mock("./use-distance-settings", () => ({
  useDistanceSettings: () => ({
    convention: "cyclic",
    handleConventionChange: vi.fn(),
    handleModeChange: vi.fn(),
    handleTimerEnabledChange: vi.fn(),
    mode: "compute",
    setTimerDuration: vi.fn(),
    timerSettings: { duration: 15, enabled: true },
  }),
}));

vi.mock("../../hooks/use-session", () => ({
  useSession: () => ({
    activeSession: null,
    dismissSummary: vi.fn(),
    handleAnswer: vi.fn(),
    startNewSession: vi.fn(),
    startSession: vi.fn(),
    status: (mockPhase === "summary"
      ? { phase: "summary", summary: makeSummary() }
      : { phase: "idle" }) satisfies SessionPhase,
    stopSession: vi.fn(),
  }),
}));

vi.mock("../../components/training-header", () => ({
  TrainingHeader: () => null,
}));
vi.mock("../../components/session-summary-modal", () => ({
  SessionSummaryModal: () => null,
}));
vi.mock("../../components/reveal-button", () => ({
  RevealButton: () => null,
}));
vi.mock("../../components/json-ld", () => ({
  buildBreadcrumbSchema: () => ({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [],
  }),
  JsonLd: () => null,
}));

beforeEach(() => {
  capturedTimerCalls = [];
  mockPhase = "idle";
  mockUseStackLimits.mockReturnValue({
    isFullDeck: false,
    limits: tooSmallLimits,
    rangeSize: 3,
    setLimits: vi.fn(),
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("Distance — effectiveTimerSettings", () => {
  it("invokes useGameTimer with enabled=false when rangeSize < MIN_DISTANCE_RANGE, even if user has the timer enabled", async () => {
    const { Distance } = await import("./distance");
    render(<Distance />);

    expect(capturedTimerCalls.length).toBeGreaterThan(0);
    for (const call of capturedTimerCalls) {
      expect(call.timerSettings.enabled).toBe(false);
    }
  });

  it("renders the rangeTooSmall alert and does NOT mount the active round prompt", async () => {
    const { Distance } = await import("./distance");
    render(<Distance />);

    expect(screen.getByText(RANGE_TOO_SMALL_REGEX)).toBeInTheDocument();
    expect(
      screen.queryByTestId("distance-prompt-card")
    ).not.toBeInTheDocument();
  });
});

describe("Distance — happy path with a valid range", () => {
  it("mounts DistanceActiveRound (prompt card visible) and does NOT render the rangeTooSmall alert", async () => {
    mockUseStackLimits.mockReturnValue({
      isFullDeck: false,
      limits: validLimits,
      rangeSize: 20,
      setLimits: vi.fn(),
    });
    const { Distance } = await import("./distance");
    render(<Distance />);

    expect(screen.getByTestId("distance-prompt-card")).toBeInTheDocument();
    expect(screen.queryByText(RANGE_TOO_SMALL_REGEX)).not.toBeInTheDocument();
  });
});

describe("Distance — timer behind the session summary", () => {
  const playable = () => {
    mockUseStackLimits.mockReturnValue({
      isFullDeck: false,
      limits: validLimits,
      rangeSize: 20,
      setLimits: vi.fn(),
    });
  };

  it("runs the question timer while no summary is open", async () => {
    playable();
    const { Distance } = await import("./distance");
    render(<Distance />);

    expect(capturedTimerCalls.at(-1)?.timerSettings.enabled).toBe(true);
  });

  it("stops the question timer while the session summary is open", async () => {
    playable();
    mockPhase = "summary";
    const { Distance } = await import("./distance");
    render(<Distance />);

    expect(capturedTimerCalls.at(-1)?.timerSettings.enabled).toBe(false);
  });
});
