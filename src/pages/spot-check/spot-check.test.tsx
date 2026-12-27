import { MantineProvider } from "@mantine/core";
import { render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROUTES } from "../../constants";
import { makeSummary } from "../../test-utils/session-factories";
import type { SessionPhase } from "../../types/session";
import { createDeckPosition, stacks } from "../../types/stacks";
import type { TimerSettings } from "../../types/timer";
import type { useSpotCheckGame } from "./use-spot-check-game";

// Capture every useSession invocation so tests can assert how the page gates
// autoStart while a deep-link param is pending.
type CapturedSessionOpts = { autoStart: boolean };
let capturedSessionCalls: CapturedSessionOpts[] = [];
// The session phase the mocked useSession reports.
let mockPhase: "idle" | "summary" = "idle";

vi.mock("../../hooks/use-session", () => ({
  useSession: (options: CapturedSessionOpts) => {
    capturedSessionCalls.push(options);
    return {
      activeSession: null,
      dismissSummary: vi.fn(),
      handleAnswer: vi.fn(),
      startNewSession: vi.fn(),
      startSession: vi.fn(),
      status: (mockPhase === "summary"
        ? { phase: "summary", summary: makeSummary() }
        : { phase: "idle" }) satisfies SessionPhase,
      stopSession: vi.fn(),
    };
  },
}));

// Captured settings setters — the deep link must apply the variant through
// these (the page's existing setters), not through some parallel path.
const handleModeChange = vi.fn();
const handleTimerEnabledChange = vi.fn();
let mockTimerEnabled = false;
// The timer settings the page hands the game hook, one entry per render.
let capturedGameTimerSettings: TimerSettings[] = [];

vi.mock("./use-spot-check-settings", () => ({
  useSpotCheckSettings: () => ({
    handleModeChange,
    handleTimerEnabledChange,
    mode: "missing",
    setTimerDuration: vi.fn(),
    timerSettings: { duration: 15, enabled: mockTimerEnabled },
  }),
}));

vi.mock("./use-spot-check-game", () => ({
  useSpotCheckGame: (
    ...[, , , timerSettings]: Parameters<typeof useSpotCheckGame>
  ) => {
    capturedGameTimerSettings.push(timerSettings);
    return {
      puzzleCards: [],
      puzzleState: {
        mode: "missing",
        puzzle: { cards: [], missingCard: null, missingIndex: 0 },
      },
      revealAnswer: vi.fn(),
      score: { fails: 0, successes: 0 },
      submitAnswer: vi.fn(),
      timeRemaining: 15,
      timerDuration: 15,
    };
  },
}));

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

vi.mock("../../services/event-bus", () => ({
  eventBus: {
    emit: {
      SPOT_CHECK_ANSWER: vi.fn(),
      SPOT_CHECK_MODE_CHANGED: vi.fn(),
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

vi.mock("../../hooks/use-card-image-preload", () => ({
  useCardImagePreload: vi.fn(),
}));

vi.mock("../../hooks/use-selected-stack", () => ({
  useRequiredStack: () => ({
    stack: stacks.mnemonica,
    stackKey: "mnemonica",
    stackName: stacks.mnemonica.name,
    stackOrder: stacks.mnemonica.order,
  }),
}));

vi.mock("../../hooks/use-stack-limits", () => ({
  useStackLimits: () => ({
    isFullDeck: true,
    limits: { end: createDeckPosition(52), start: createDeckPosition(1) },
    rangeSize: 52,
    setLimits: vi.fn(),
  }),
}));

// Stub the heavy children so the tests only exercise the page's deep-link
// wiring.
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

// Mount the page one commit AFTER the Router so the Router's history listener
// is attached before useSuggestionDeepLink's layout-effect navigate() fires —
// same rationale as DeferredMount in use-suggestion-deep-link.test.tsx.
function DeferredMount({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted ? children : null;
}

const renderPage = async (initialEntry: string) => {
  // Lazy import after mocks are set up.
  const { SpotCheck } = await import("./spot-check");
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <MantineProvider>
        <DeferredMount>
          <SpotCheck />
        </DeferredMount>
      </MantineProvider>
    </MemoryRouter>
  );
};

beforeEach(() => {
  capturedSessionCalls = [];
  capturedGameTimerSettings = [];
  mockPhase = "idle";
  mockTimerEnabled = false;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("SpotCheck — ?try deep-link preselect", () => {
  it("applies a valid ?try mode through the settings setter and gates autoStart until the param is consumed", async () => {
    await renderPage(`${ROUTES.spotCheck}?try=swapped`);

    await waitFor(() => {
      expect(handleModeChange).toHaveBeenCalledWith("swapped");
    });
    // While the param was pending, the session must not auto-start.
    expect(capturedSessionCalls[0]?.autoStart).toBe(false);
    // Once the layout effect strips the param, auto-start is released.
    await waitFor(() => {
      expect(capturedSessionCalls.at(-1)?.autoStart).toBe(true);
    });
  });

  it("ignores an invalid ?try value but still strips it and releases autoStart", async () => {
    await renderPage(`${ROUTES.spotCheck}?try=not-a-mode`);

    await waitFor(() => {
      expect(capturedSessionCalls.at(-1)?.autoStart).toBe(true);
    });
    expect(handleModeChange).not.toHaveBeenCalled();
    // The pending param still gated the initial auto-start.
    expect(capturedSessionCalls[0]?.autoStart).toBe(false);
  });

  it("auto-starts immediately when no deep-link params are present", async () => {
    await renderPage(ROUTES.spotCheck);

    await waitFor(() => {
      expect(capturedSessionCalls.length).toBeGreaterThan(0);
    });
    expect(capturedSessionCalls[0]?.autoStart).toBe(true);
    expect(handleModeChange).not.toHaveBeenCalled();
  });
});

describe("SpotCheck — timer behind the session summary", () => {
  it("runs the question timer while no summary is open", async () => {
    mockTimerEnabled = true;
    await renderPage(ROUTES.spotCheck);

    await waitFor(() => {
      expect(capturedGameTimerSettings.at(-1)).toEqual({
        duration: 15,
        enabled: true,
      });
    });
  });

  it("stops the question timer while the session summary is open", async () => {
    mockTimerEnabled = true;
    mockPhase = "summary";
    await renderPage(ROUTES.spotCheck);

    await waitFor(() => {
      expect(capturedGameTimerSettings.at(-1)).toEqual({
        duration: 15,
        enabled: false,
      });
    });
  });
});
