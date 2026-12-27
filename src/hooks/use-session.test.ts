import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { createElement, StrictMode } from "react";
import { flushSync } from "react-dom";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_TIME_STATS_LSK,
  LAST_SAVE_FAILED_LSK,
  SESSION_HISTORY_LSK,
} from "../constants";
import type { DistanceConvention, DistanceMode } from "../types/distance";
import type { FlashcardMode } from "../types/flashcard";
import { isFlashcardMode } from "../types/flashcard";
import type {
  ActiveSession,
  AllTimeStats,
  SessionRecord,
} from "../types/session";
import type { StackLimits } from "../types/stack-limits";
import { DEFAULT_STACK_LIMITS } from "../types/stack-limits";
import type { DeckPosition, StackKey } from "../types/stacks";
import { createDeckPosition } from "../types/stacks";
import { announceAppReset } from "../utils/app-reset";
import type { SessionCheckpoint } from "../utils/session-persistence";
import type { SessionPhase } from "./use-session";
import { tryHandler, useSuggestionDeepLink } from "./use-suggestion-deep-link";

function assertPhase<P extends SessionPhase["phase"]>(
  status: SessionPhase,
  phase: P
): asserts status is Extract<SessionPhase, { phase: P }> {
  if (status.phase !== phase) {
    throw new Error(`expected phase "${phase}", got "${status.phase}"`);
  }
}

const mockBuildSessionRecord = vi.fn();
const mockSaveSessionRecord = vi.fn();
const mockReadSessionHistory = vi.fn();
const mockReadAllTimeStats = vi.fn();
const mockComputeSessionSummary = vi.fn();
const mockUpdateAllTimeStats = vi.fn();
const mockEventBusEmit = {
  FLASHCARD_ANSWER: vi.fn(),
  FLASHCARD_MODE_CHANGED: vi.fn(),
  SESSION_COMPLETED: vi.fn(),
  SESSION_STARTED: vi.fn(),
  STACK_SELECTED: vi.fn(),
};

// vi.mock cannot intercept finalizeSession's calls inside its own module, so
// this stand-in calls the mocks. The union lets a test return a failure.
type MockFinalizeResult =
  | { ok: true; summary: unknown }
  | {
      ok: false;
      reason:
        | "write-failed"
        | "serialize-failed"
        | "corrupt"
        | "corrupt-prior-state";
    };
const mockFinalizeSession = vi.fn(
  (
    session: ActiveSession,
    _checkpoint?: SessionCheckpoint
  ): MockFinalizeResult => {
    const record = mockBuildSessionRecord(session);
    mockSaveSessionRecord(record);
    const history = mockReadSessionHistory();
    const allTimeStats = mockReadAllTimeStats();
    const summary = mockComputeSessionSummary(record, history, allTimeStats);
    mockUpdateAllTimeStats(record);
    mockEventBusEmit.SESSION_COMPLETED({
      accuracy: record.accuracy,
      mode: record.mode,
      questionsCompleted: record.questionsCompleted,
    });
    return { ok: true, summary };
  }
);

vi.mock("../utils/session-persistence", async () => {
  const actual = await vi.importActual<
    typeof import("../utils/session-persistence")
  >("../utils/session-persistence");
  return {
    ...actual,
    finalizeSession: (session: ActiveSession, checkpoint?: SessionCheckpoint) =>
      mockFinalizeSession(session, checkpoint),
  };
});

vi.mock("../services/event-bus", () => ({
  eventBus: { emit: mockEventBusEmit },
}));

const mockNotificationsShow = vi.fn();
vi.mock("@mantine/notifications", () => ({
  notifications: {
    show: (args: unknown) => mockNotificationsShow(args),
  },
}));

const mockTrackError = vi.fn();
vi.mock("../services/analytics", () => ({
  analytics: {
    trackError: (...args: unknown[]) => mockTrackError(...args),
  },
}));

const mockReadBreadcrumb = vi.fn();
const mockClearBreadcrumb = vi.fn();
const mockHasNotifShown = vi.fn();
const mockMarkNotifShown = vi.fn();
const mockWriteBreadcrumb = vi.fn();
const mockClearBreadcrumbForSession = vi.fn();
vi.mock("../utils/session-breadcrumbs", () => ({
  clearLastSaveFailedBreadcrumb: () => mockClearBreadcrumb(),
  clearLastSaveFailedBreadcrumbForSession: (sessionId: string) =>
    mockClearBreadcrumbForSession(sessionId),
  hasLastSaveFailedNotificationBeenShown: (failedAt: string) =>
    mockHasNotifShown(failedAt),
  markLastSaveFailedNotificationShown: (failedAt: string) =>
    mockMarkNotifShown(failedAt),
  readLastSaveFailedBreadcrumb: () => mockReadBreadcrumb(),
  writeLastSaveFailedBreadcrumb: (...args: unknown[]) =>
    mockWriteBreadcrumb(...args),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { useSession } = await import("./use-session");
const { buildSessionRecord } = await import("../utils/session-persistence");
const { finalizeSession: actualFinalizeSession } = await vi.importActual<
  typeof import("../utils/session-persistence")
>("../utils/session-persistence");
const { deriveFeatureUsage } = await import("../utils/feature-usage");
const actualBreadcrumbs = await vi.importActual<
  typeof import("../utils/session-breadcrumbs")
>("../utils/session-breadcrumbs");

type SessionRenderProps = {
  mode?: "flashcard" | "acaan";
  stackKey?: StackKey;
  stackLimits?: StackLimits;
};

type DistanceRenderProps = {
  distanceMode?: DistanceMode;
  distanceConvention?: DistanceConvention;
};

describe("useSession hook", () => {
  let uuidCounter: number;

  beforeEach(() => {
    vi.clearAllMocks();
    uuidCounter = 0;

    // Otherwise the mount effect dereferences `failedAt` on undefined.
    mockReadBreadcrumb.mockReturnValue(null);
    mockHasNotifShown.mockReturnValue(false);

    vi.stubGlobal("crypto", {
      ...globalThis.crypto,
      randomUUID: () => {
        uuidCounter += 1;
        return `test-uuid-${uuidCounter}`;
      },
    });

    mockBuildSessionRecord.mockImplementation((session: ActiveSession) => ({
      accuracy:
        session.successes + session.fails > 0
          ? session.successes / (session.successes + session.fails)
          : 0,
      bestStreak: session.bestStreak,
      config: session.config,
      durationSeconds: 600,
      endedAt: "2025-01-01T00:10:00.000Z",
      fails: session.fails,
      id: session.id,
      mode: session.mode,
      questionsCompleted: session.questionsCompleted,
      stackKey: session.stackKey,
      startedAt: session.startedAt,
      successes: session.successes,
    }));
    mockReadSessionHistory.mockReturnValue([]);
    mockReadAllTimeStats.mockReturnValue({});
    mockComputeSessionSummary.mockImplementation((record: unknown) => ({
      encouragement: "Nice!",
      isAccuracyImprovement: false,
      isNewGlobalBestStreak: false,
      previousAverageAccuracy: null,
      record,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts in idle phase", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    expect(result.current.status.phase).toBe("idle");
    expect(result.current.activeSession).toBeNull();
  });

  it("transitions from idle to active when startSession is called", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    const { status } = result.current;
    assertPhase(status, "active");
    expect(status.session.id).toBe("test-uuid-1");
    expect(status.session.mode).toBe("flashcard");
    expect(status.session.stackKey).toBe("mnemonica");
    expect(status.session.config).toEqual({ type: "open" });
    expect(result.current.activeSession).not.toBeNull();
    expect(mockEventBusEmit.SESSION_STARTED).toHaveBeenCalledWith({
      config: { type: "open" },
      focused: false,
      mode: "flashcard",
      rangeSize: 52,
    });
  });

  it("auto-starts an open session on mount when autoStart is true", () => {
    const { result } = renderHook(() =>
      useSession({ autoStart: true, mode: "flashcard", stackKey: "mnemonica" })
    );

    const { status } = result.current;
    assertPhase(status, "active");
    expect(status.session.config).toEqual({ type: "open" });
  });

  it("does not auto-start when autoStart is false", () => {
    const { result } = renderHook(() =>
      useSession({ autoStart: false, mode: "flashcard", stackKey: "mnemonica" })
    );

    expect(result.current.status.phase).toBe("idle");
  });

  it("auto-starts when autoStart flips false to true (deep-link consumed on an already-mounted page)", () => {
    const { result, rerender } = renderHook(
      ({ autoStart }: { autoStart: boolean }) =>
        useSession({ autoStart, mode: "flashcard", stackKey: "mnemonica" }),
      { initialProps: { autoStart: false } }
    );
    expect(result.current.status.phase).toBe("idle");

    rerender({ autoStart: true });

    assertPhase(result.current.status, "active");
  });

  it("does not auto-restart after Stop returns to idle (autoStart unchanged is not a re-arm)", () => {
    const { result } = renderHook(() =>
      useSession({ autoStart: true, mode: "flashcard", stackKey: "mnemonica" })
    );
    assertPhase(result.current.status, "active");

    act(() => {
      result.current.stopSession();
    });

    expect(result.current.status.phase).toBe("idle");
  });

  it("re-arms auto-start across the real deep-link cascade (summary 'Try it', #698)", () => {
    // The rerender test flushes effects between renders. Here one act() drives
    // the real cascade (dismiss and ?try= in one commit, then the strip), so
    // React's own effect order decides whether `justArmed` fires.
    const noop = () => {
      // Mode application is covered in use-suggestion-deep-link.test.tsx.
    };
    // StrictMode as in main.tsx, so the effect's double run on mount is exercised.
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        StrictMode,
        null,
        createElement(
          MemoryRouter,
          { initialEntries: ["/flashcard/"] },
          children
        )
      );

    const { result } = renderHook(
      () => {
        const navigate = useNavigate();
        const deepLinkPending = useSuggestionDeepLink({
          tryHandlers: [tryHandler(isFlashcardMode, noop)],
        });
        const sessionApi = useSession({
          autoStart: !deepLinkPending,
          mode: "flashcard",
          stackKey: "mnemonica",
        });
        return { navigate, sessionApi };
      },
      { wrapper }
    );

    assertPhase(result.current.sessionApi.status, "active");
    const firstId = result.current.sessionApi.status.session.id;

    // handleTryIt's batched dismiss and navigation, as one click.
    act(() => {
      result.current.sessionApi.stopSession();
      result.current.navigate("/flashcard/?try=neighbor");
    });

    assertPhase(result.current.sessionApi.status, "active");
    expect(result.current.sessionApi.status.session.id).not.toBe(firstId);
  });

  it("captures timed=true from options onto the active session", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica", timed: true })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    const { status } = result.current;
    assertPhase(status, "active");
    expect(status.session.timed).toBe(true);
  });

  it("defaults timed to false when the option is omitted", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    const { status } = result.current;
    assertPhase(status, "active");
    expect(status.session.timed).toBe(false);
  });

  it("increments successes and streak on a correct answer", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });

    expect(result.current.activeSession?.successes).toBe(1);
    expect(result.current.activeSession?.currentStreak).toBe(1);
    expect(result.current.activeSession?.bestStreak).toBe(1);
    expect(result.current.activeSession?.questionsCompleted).toBe(1);

    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });

    expect(result.current.activeSession?.successes).toBe(2);
    expect(result.current.activeSession?.currentStreak).toBe(2);
    expect(result.current.activeSession?.bestStreak).toBe(2);
  });

  it("increments fails and resets streak on an incorrect answer", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    expect(result.current.activeSession?.currentStreak).toBe(2);
    expect(result.current.activeSession?.bestStreak).toBe(2);

    act(() => {
      result.current.handleAnswer({ correct: false, questionAdvanced: true });
    });

    expect(result.current.activeSession?.fails).toBe(1);
    expect(result.current.activeSession?.currentStreak).toBe(0);
    expect(result.current.activeSession?.bestStreak).toBe(2);
  });

  it("increments questionsCompleted only when questionAdvanced is true", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    expect(result.current.activeSession?.questionsCompleted).toBe(1);

    act(() => {
      result.current.handleAnswer({ correct: false, questionAdvanced: false });
    });
    expect(result.current.activeSession?.questionsCompleted).toBe(1);

    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    expect(result.current.activeSession?.questionsCompleted).toBe(2);
  });

  it("auto-completes a structured session when totalQuestions is reached", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ totalQuestions: 10, type: "structured" });
    });

    for (let i = 0; i < 9; i += 1) {
      act(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
    }

    expect(result.current.activeSession?.questionsCompleted).toBe(9);
    expect(result.current.status.phase).toBe("active");

    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });

    expect(result.current.status.phase).toBe("summary");
    expect(mockBuildSessionRecord).toHaveBeenCalled();
    expect(mockSaveSessionRecord).toHaveBeenCalled();
    expect(mockEventBusEmit.SESSION_COMPLETED).toHaveBeenCalled();
  });

  it("saves a finished session once when a new one starts before its queued save runs", async () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );
    act(() => {
      result.current.startSession({ totalQuestions: 1, type: "structured" });
    });

    // Two discrete events back to back: the first queues the finished session
    // and the second lands before React runs the flush effect. act() would
    // drain the effects in between, so drive React directly.
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      flushSync(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
      flushSync(() => {
        result.current.startSession({ totalQuestions: 1, type: "structured" });
      });
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }

    expect(mockFinalizeSession).toHaveBeenCalledOnce();
    expect(result.current.status.phase).toBe("active");
    expect(result.current.activeSession?.questionsCompleted).toBe(0);
  });

  it("auto-finalize persists same-event sibling increments alongside the question advance", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ totalQuestions: 1, type: "structured" });
    });

    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });

    expect(result.current.status.phase).toBe("summary");
    expect(mockBuildSessionRecord).toHaveBeenCalledOnce();
    expect(mockBuildSessionRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        bestStreak: 1,
        currentStreak: 1,
        questionsCompleted: 1,
        successes: 1,
      })
    );
  });

  it("auto-finalize requests at most once per session id even if the threshold remains met across multiple renders", () => {
    // A failed write keeps the target met, and finalizedIdsRef records only
    // successes, so only the auto-finalize ref stops a second request.
    mockFinalizeSession.mockReturnValueOnce({
      ok: false,
      reason: "write-failed",
    });

    const { result, rerender } = renderHook(
      (props: SessionRenderProps) =>
        useSession(
          props.mode === "acaan"
            ? { mode: "acaan", stackKey: props.stackKey ?? "mnemonica" }
            : { mode: "flashcard", stackKey: props.stackKey ?? "mnemonica" }
        ),
      { initialProps: {} }
    );

    act(() => {
      result.current.startSession({ totalQuestions: 1, type: "structured" });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    rerender({});
    rerender({});
    rerender({});
    rerender({});

    expect(result.current.status.phase).toBe("active");
    expect(mockFinalizeSession).toHaveBeenCalledOnce();
  });

  it("returns to idle when stopping an open session with fewer than 3 questions", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    act(() => {
      result.current.handleAnswer({ correct: true, questionAdvanced: true });
    });
    expect(result.current.activeSession?.questionsCompleted).toBe(2);

    act(() => {
      result.current.stopSession();
    });

    expect(result.current.status.phase).toBe("idle");
    expect(mockBuildSessionRecord).not.toHaveBeenCalled();
    expect(mockSaveSessionRecord).not.toHaveBeenCalled();
  });

  it("persists and shows summary when stopping an open session with 3 or more questions", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    for (let i = 0; i < 3; i += 1) {
      act(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
    }
    expect(result.current.activeSession?.questionsCompleted).toBe(3);

    act(() => {
      result.current.stopSession();
    });

    expect(result.current.status.phase).toBe("summary");
    expect(mockBuildSessionRecord).toHaveBeenCalled();
    expect(mockSaveSessionRecord).toHaveBeenCalled();
    expect(mockComputeSessionSummary).toHaveBeenCalled();
    expect(mockUpdateAllTimeStats).toHaveBeenCalled();
    expect(mockEventBusEmit.SESSION_COMPLETED).toHaveBeenCalled();
  });

  it("dismissSummary returns to idle from summary phase", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ totalQuestions: 10, type: "structured" });
    });

    for (let i = 0; i < 10; i += 1) {
      act(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
    }

    expect(result.current.status.phase).toBe("summary");

    act(() => {
      result.current.dismissSummary();
    });

    expect(result.current.status.phase).toBe("idle");
    expect(result.current.activeSession).toBeNull();
  });

  it("startNewSession dismisses summary and starts a new session with the same config", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "flashcard", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ totalQuestions: 10, type: "structured" });
    });

    for (let i = 0; i < 10; i += 1) {
      act(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
    }

    expect(result.current.status.phase).toBe("summary");

    act(() => {
      result.current.startNewSession();
    });

    expect(result.current.status.phase).toBe("active");
    expect(result.current.activeSession).not.toBeNull();
    expect(result.current.activeSession?.config).toEqual({
      totalQuestions: 10,
      type: "structured",
    });
    expect(result.current.activeSession?.successes).toBe(0);
    expect(result.current.activeSession?.fails).toBe(0);
    expect(result.current.activeSession?.questionsCompleted).toBe(0);
  });

  it("starts a distance session with explicit distanceMode and distanceConvention", () => {
    const { result } = renderHook(
      (props: DistanceRenderProps) =>
        useSession({
          distanceConvention: props.distanceConvention,
          distanceMode: props.distanceMode,
          mode: "distance",
          stackKey: "mnemonica",
        }),
      {
        initialProps: {
          distanceConvention: "signed",
          distanceMode: "compute",
        },
      }
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    expect(result.current.status.phase).toBe("active");
    expect(result.current.activeSession?.mode).toBe("distance");
    if (result.current.activeSession?.mode === "distance") {
      expect(result.current.activeSession.distanceMode).toBe("compute");
      expect(result.current.activeSession.distanceConvention).toBe("signed");
    }
  });

  it("falls back to default distanceMode and distanceConvention when undefined", () => {
    const { result } = renderHook(() =>
      useSession({ mode: "distance", stackKey: "mnemonica" })
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    expect(result.current.activeSession?.mode).toBe("distance");
    if (result.current.activeSession?.mode === "distance") {
      expect(result.current.activeSession.distanceMode).toBe("both");
      expect(result.current.activeSession.distanceConvention).toBe("cyclic");
    }
  });

  it("emits SESSION_STARTED with mode 'distance'", () => {
    const { result } = renderHook(() =>
      useSession({
        distanceConvention: "cyclic",
        distanceMode: "apply",
        mode: "distance",
        stackKey: "mnemonica",
      })
    );

    act(() => {
      result.current.startSession({ totalQuestions: 10, type: "structured" });
    });

    expect(mockEventBusEmit.SESSION_STARTED).toHaveBeenCalledWith({
      config: { totalQuestions: 10, type: "structured" },
      focused: false,
      mode: "distance",
      rangeSize: 52,
    });
  });

  it("emits SESSION_STARTED with the size of the stack range current at start", () => {
    const { result, rerender } = renderHook(
      ({ stackLimits }: { stackLimits: StackLimits }) =>
        useSession({ mode: "flashcard", stackKey: "mnemonica", stackLimits }),
      { initialProps: { stackLimits: DEFAULT_STACK_LIMITS } }
    );
    rerender({
      stackLimits: {
        end: createDeckPosition(21),
        start: createDeckPosition(5),
      },
    });

    act(() => {
      result.current.startSession({ totalQuestions: 30, type: "structured" });
    });

    expect(mockEventBusEmit.SESSION_STARTED).toHaveBeenCalledWith({
      config: { totalQuestions: 30, type: "structured" },
      focused: false,
      mode: "flashcard",
      rangeSize: 17,
    });
  });

  it("re-snapshots stackLimits in the active session when limits change mid-session", () => {
    const limitsA = DEFAULT_STACK_LIMITS;
    const limitsB: StackLimits = {
      end: createDeckPosition(20),
      start: createDeckPosition(1),
    };

    const { result, rerender } = renderHook(
      ({ stackLimits }: { stackLimits: StackLimits }) =>
        useSession({
          mode: "flashcard",
          stackKey: "mnemonica",
          stackLimits,
        }),
      { initialProps: { stackLimits: limitsA } }
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });
    expect(result.current.activeSession?.stackLimits).toEqual(limitsA);

    rerender({ stackLimits: limitsB });

    expect(result.current.activeSession?.stackLimits).toEqual(limitsB);
  });

  it("does not re-snapshot when limits are structurally equal across renders", () => {
    const limits: StackLimits = {
      end: createDeckPosition(20),
      start: createDeckPosition(1),
    };
    const sameLimitsNewRef: StackLimits = {
      end: createDeckPosition(20),
      start: createDeckPosition(1),
    };

    const { result, rerender } = renderHook(
      ({ stackLimits }: { stackLimits: StackLimits }) =>
        useSession({
          mode: "flashcard",
          stackKey: "mnemonica",
          stackLimits,
        }),
      { initialProps: { stackLimits: limits } }
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });
    const sessionBefore = result.current.activeSession;
    expect(sessionBefore?.stackLimits).toEqual(limits);

    rerender({ stackLimits: sameLimitsNewRef });

    expect(result.current.activeSession).toBe(sessionBefore);
  });

  it("does not fire the re-snapshot effect while phase is idle", () => {
    const limitsA = DEFAULT_STACK_LIMITS;
    const limitsB: StackLimits = {
      end: createDeckPosition(20),
      start: createDeckPosition(1),
    };

    const { result, rerender } = renderHook(
      ({ stackLimits }: { stackLimits: StackLimits }) =>
        useSession({
          mode: "flashcard",
          stackKey: "mnemonica",
          stackLimits,
        }),
      { initialProps: { stackLimits: limitsA } }
    );

    expect(result.current.status.phase).toBe("idle");

    rerender({ stackLimits: limitsB });

    expect(result.current.status.phase).toBe("idle");
    expect(result.current.activeSession).toBeNull();
  });

  it("patches a queued pendingFinalizationRef when limits change after stopSession", () => {
    const limitsA = DEFAULT_STACK_LIMITS;
    const limitsB: StackLimits = {
      end: createDeckPosition(20),
      start: createDeckPosition(1),
    };

    const { result, rerender } = renderHook(
      ({ stackLimits }: { stackLimits: StackLimits }) =>
        useSession({
          mode: "flashcard",
          stackKey: "mnemonica",
          stackLimits,
        }),
      { initialProps: { stackLimits: limitsA } }
    );

    act(() => {
      result.current.startSession({ type: "open" });
    });

    for (let i = 0; i < 3; i += 1) {
      act(() => {
        result.current.handleAnswer({ correct: true, questionAdvanced: true });
      });
    }

    // One act(), so the re-snapshot patches the queued session before the flush.
    act(() => {
      result.current.stopSession();
      rerender({ stackLimits: limitsB });
    });

    expect(result.current.status.phase).toBe("summary");
    const { calls } = mockBuildSessionRecord.mock;
    const finalizedSession = calls.at(-1)?.[0];
    expect(finalizedSession?.stackLimits).toEqual(limitsB);
  });

  describe("focus positions", () => {
    const focusList = [23, 24, 28, 29, 30, 31, 42].map(createDeckPosition);
    type ScopeProps = { stackKey?: StackKey } & (
      | { focusPositions: readonly DeckPosition[]; stackLimits?: undefined }
      | { stackLimits?: StackLimits; focusPositions?: undefined }
    );
    const renderFlashcardSession = (initialProps: ScopeProps) =>
      renderHook(
        ({ stackKey = "mnemonica", ...scope }: ScopeProps) =>
          useSession({ ...scope, mode: "flashcard", stackKey }),
        { initialProps }
      );

    it("records the focus list instead of a range and reports its size at start", () => {
      const { result } = renderFlashcardSession({ focusPositions: focusList });

      act(() => {
        result.current.startSession({ totalQuestions: 7, type: "structured" });
      });

      const session = result.current.activeSession;
      expect(session?.mode).toBe("flashcard");
      if (session?.mode === "flashcard") {
        expect(session.focusPositions).toEqual(focusList);
      }
      expect(session?.stackLimits).toBeUndefined();
      expect(mockEventBusEmit.SESSION_STARTED).toHaveBeenCalledWith({
        config: { totalQuestions: 7, type: "structured" },
        focused: true,
        mode: "flashcard",
        rangeSize: 7,
      });
    });

    it("treats an empty focus list as no focus", () => {
      const { result } = renderFlashcardSession({ focusPositions: [] });

      act(() => {
        result.current.startSession({ type: "open" });
      });

      const session = result.current.activeSession;
      expect(session?.mode).toBe("flashcard");
      if (session?.mode === "flashcard") {
        expect(session.focusPositions).toBeUndefined();
      }
      expect(mockEventBusEmit.SESSION_STARTED).toHaveBeenCalledWith({
        config: { type: "open" },
        focused: false,
        mode: "flashcard",
        rangeSize: 52,
      });
    });

    it("re-snapshots when a focus list replaces the range mid-session", () => {
      const { result, rerender } = renderFlashcardSession({
        stackLimits: DEFAULT_STACK_LIMITS,
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });

      rerender({ focusPositions: focusList, stackLimits: undefined });

      expect(result.current.activeSession).toMatchObject({
        focusPositions: focusList,
        mode: "flashcard",
        stackLimits: undefined,
      });
    });

    it("re-snapshots when one focus list replaces another mid-session", () => {
      const otherList = [2, 3, 4, 5, 6, 7, 8].map(createDeckPosition);
      const { result, rerender } = renderFlashcardSession({
        focusPositions: focusList,
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }

      rerender({ focusPositions: otherList });
      expect(result.current.activeSession).toMatchObject({
        focusPositions: otherList,
      });
      act(() => {
        result.current.stopSession();
      });

      expect(mockBuildSessionRecord.mock.calls.at(-1)?.[0]).toMatchObject({
        focusPositions: otherList,
      });
    });

    it("saves a session with its own stack's list when the stack changes", () => {
      const aronsonRange: StackLimits = {
        end: createDeckPosition(13),
        start: createDeckPosition(1),
      };
      const { result, rerender } = renderFlashcardSession({
        focusPositions: focusList,
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }

      act(() => {
        rerender({ stackKey: "aronson", stackLimits: aronsonRange });
      });

      expect(mockBuildSessionRecord.mock.calls.at(-1)?.[0]).toMatchObject({
        focusPositions: focusList,
        stackKey: "mnemonica",
        stackLimits: undefined,
      });
    });

    it("does not re-snapshot when an equal focus list arrives as a new array", () => {
      const { result, rerender } = renderFlashcardSession({
        focusPositions: focusList,
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });
      const sessionBefore = result.current.activeSession;

      rerender({ focusPositions: [...focusList] });

      expect(result.current.activeSession).toBe(sessionBefore);
    });

    it("persists the range again when the focus list is cleared before Stop", () => {
      const { result, rerender } = renderFlashcardSession({
        focusPositions: focusList,
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }

      act(() => {
        result.current.stopSession();
        rerender({ stackLimits: DEFAULT_STACK_LIMITS });
      });

      const finalizedSession = mockBuildSessionRecord.mock.calls.at(-1)?.[0];
      expect(finalizedSession?.stackLimits).toEqual(DEFAULT_STACK_LIMITS);
      expect(
        finalizedSession?.mode === "flashcard"
          ? finalizedSession.focusPositions
          : "not flashcard"
      ).toBeUndefined();
    });
  });

  describe("flush effect — persistence failure surfacing", () => {
    const runStopFlow = (result: {
      current: ReturnType<typeof useSession>;
    }) => {
      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }
      act(() => {
        result.current.stopSession();
      });
    };

    it("shows the generic save-failed notification and keeps phase active when finalize returns write-failed", () => {
      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "write-failed",
      });
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runStopFlow(result);

      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "red",
          message: "errors.sessionSaveFailed.message",
          title: "errors.sessionSaveFailed.title",
        })
      );
      expect(result.current.status.phase).toBe("active");
      // `name` is GA's action dimension, shared with useLocalDb's write path.
      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=write-failed",
          name: "LocalDbWriteFailed",
        }),
        "useSession:flush"
      );
    });

    it("shows the corrupt-storage notification and reports analytics when finalize returns corrupt", () => {
      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "corrupt",
      });
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runStopFlow(result);

      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "red",
          message: "errors.sessionStorageCorrupt.message",
          title: "errors.sessionStorageCorrupt.title",
        })
      );
      // corrupt is two failed writes (stats, then the history rollback).
      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=corrupt",
          name: "LocalDbWriteFailed",
        }),
        "useSession:flush"
      );
      expect(result.current.status.phase).toBe("idle");
    });

    it("shows the corrupt-storage notification when finalize returns corrupt-prior-state (refused to overwrite)", () => {
      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "corrupt-prior-state",
      });
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runStopFlow(result);

      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "red",
          title: "errors.sessionStorageCorrupt.title",
        })
      );
      // No write failed (it refused to overwrite), so not the write bucket.
      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=corrupt-prior-state",
          name: "LocalDbPersistenceFailed",
        }),
        "useSession:flush"
      );
    });

    it("ends the session after a corrupt-prior-state failure so Stop is never a silent no-op", () => {
      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "corrupt-prior-state",
      });
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runStopFlow(result);

      expect(result.current.status).toEqual({ phase: "idle" });
      expect(result.current.activeSession).toBeNull();
      expect(mockNotificationsShow).toHaveBeenCalledOnce();

      act(() => {
        result.current.stopSession();
      });
      expect(result.current.status).toEqual({ phase: "idle" });
      expect(mockFinalizeSession).toHaveBeenCalledOnce();
    });

    it("reports analytics on serialize-failed but uses the generic notification (recoverable bucket)", () => {
      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "serialize-failed",
      });
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runStopFlow(result);

      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "errors.sessionSaveFailed.title",
        })
      );
      // serialize-failed attempted no write.
      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=serialize-failed",
          name: "LocalDbPersistenceFailed",
        }),
        "useSession:flush"
      );
    });
  });

  describe("startSession — prior-session auto-save failure surfacing", () => {
    const runSessionPastSaveThreshold = (result: {
      current: ReturnType<typeof useSession>;
    }) => {
      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }
    };

    it("shows the yellow session-discarded notification and reports analytics when auto-saving the prior session fails with write-failed", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runSessionPastSaveThreshold(result);

      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "write-failed",
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });

      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=write-failed",
          name: "LocalDbWriteFailed",
        }),
        "useSession:startSession"
      );
      // Yellow, not the flush's red: the prior session is dropped either way,
      // so there is no retry to invite.
      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "yellow",
          message: "errors.lastSaveFailed.message",
          title: "errors.lastSaveFailed.title",
        })
      );
      const { status } = result.current;
      assertPhase(status, "active");
      expect(status.session.questionsCompleted).toBe(0);
    });

    it("shows the red corrupt-storage notification when auto-saving the prior session fails with corrupt", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      runSessionPastSaveThreshold(result);

      mockFinalizeSession.mockReturnValueOnce({
        ok: false,
        reason: "corrupt",
      });
      act(() => {
        result.current.startSession({ type: "open" });
      });

      expect(mockTrackError).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "reason=corrupt",
          name: "LocalDbWriteFailed",
        }),
        "useSession:startSession"
      );
      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "red",
          message: "errors.sessionStorageCorrupt.message",
          title: "errors.sessionStorageCorrupt.title",
        })
      );
    });
  });

  describe("last-save-failed breadcrumb on mount", () => {
    beforeEach(() => {
      mockHasNotifShown.mockReturnValue(false);
    });

    it("surfaces a yellow notification and clears the breadcrumb when one was left by the prior session", () => {
      mockReadBreadcrumb.mockReturnValueOnce({
        failedAt: "2025-01-01T00:00:00.000Z",
        reason: "write-failed",
      });

      renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "yellow",
          message: "errors.lastSaveFailed.message",
          title: "errors.lastSaveFailed.title",
        })
      );
      expect(mockClearBreadcrumb).toHaveBeenCalledOnce();
    });

    it("does nothing when no breadcrumb is present", () => {
      mockReadBreadcrumb.mockReturnValueOnce(null);

      renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      expect(mockNotificationsShow).not.toHaveBeenCalled();
      expect(mockClearBreadcrumb).not.toHaveBeenCalled();
    });

    it("shows the mount-time notification at most once even when clearLastSaveFailedBreadcrumb cannot actually clear the breadcrumb", () => {
      // A stuck breadcrumb: the clear is silent but every read still returns
      // it. This pins the within-mount latch; the sentinel tests cover mounts.
      mockReadBreadcrumb.mockReturnValue({
        failedAt: "2025-01-01T00:00:00.000Z",
        reason: "write-failed",
      });
      mockClearBreadcrumb.mockImplementation(() => undefined);

      const { rerender } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );
      rerender();
      rerender();

      const lastSaveFailedShows = mockNotificationsShow.mock.calls.filter(
        (call) => call[0]?.title === "errors.lastSaveFailed.title"
      );
      expect(lastSaveFailedShows).toHaveLength(1);
    });

    it("suppresses the notification when the sentinel already matches the breadcrumb's failedAt (across-mount loop fix, issue #629)", () => {
      mockReadBreadcrumb.mockReturnValueOnce({
        failedAt: "2025-01-01T00:00:00.000Z",
        reason: "write-failed",
      });
      mockHasNotifShown.mockReturnValueOnce(true);

      renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      const lastSaveFailedShows = mockNotificationsShow.mock.calls.filter(
        (call) => call[0]?.title === "errors.lastSaveFailed.title"
      );
      expect(lastSaveFailedShows).toHaveLength(0);
      expect(mockClearBreadcrumb).not.toHaveBeenCalled();
      expect(mockMarkNotifShown).not.toHaveBeenCalled();
    });

    it("marks the sentinel with the breadcrumb's failedAt before showing on the first mount", () => {
      const failedAt = "2025-01-01T00:00:00.000Z";
      mockReadBreadcrumb.mockReturnValueOnce({
        failedAt,
        reason: "write-failed",
      });
      mockHasNotifShown.mockReturnValueOnce(false);

      renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      expect(mockClearBreadcrumb).toHaveBeenCalledOnce();
      expect(mockMarkNotifShown).toHaveBeenCalledWith(failedAt);
      expect(mockNotificationsShow).toHaveBeenCalledWith(
        expect.objectContaining({
          color: "yellow",
          message: "errors.lastSaveFailed.message",
          title: "errors.lastSaveFailed.title",
        })
      );
    });

    it("queries the sentinel using the breadcrumb's failedAt — pins the keying contract", () => {
      const failedAt = "2025-06-15T08:30:42.123Z";
      mockReadBreadcrumb.mockReturnValueOnce({
        failedAt,
        reason: "serialize-failed",
      });

      renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      expect(mockHasNotifShown).toHaveBeenCalledWith(failedAt);
    });
  });

  describe("flush effect — language-change isolation (M7)", () => {
    it("does not re-finalize a completed session on a language change re-render", () => {
      const { result, rerender } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );

      act(() => {
        result.current.startSession({ type: "open" });
      });
      for (let i = 0; i < 3; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }
      act(() => {
        result.current.stopSession();
      });
      expect(result.current.status.phase).toBe("summary");
      const finalizeCallsAfterStop = mockFinalizeSession.mock.calls.length;

      // Stand-ins for the re-renders a language switch causes.
      rerender();
      rerender();

      expect(mockFinalizeSession.mock.calls.length).toBe(
        finalizeCallsAfterStop
      );
    });
  });

  describe("variant change mid-session", () => {
    const answerQuestions = (
      result: { current: ReturnType<typeof useSession> },
      count: number
    ) => {
      for (let i = 0; i < count; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }
    };

    const cardOnlyProps: { flashcardMode: FlashcardMode } = {
      flashcardMode: "cardonly",
    };

    const savedRecords = () =>
      mockFinalizeSession.mock.calls.map(([session]) =>
        buildSessionRecord(session)
      );

    it("saves the questions answered in the first flashcard sub-mode under it and continues in a new session under the second", () => {
      const { result, rerender } = renderHook(
        ({ flashcardMode }: { flashcardMode: FlashcardMode }) =>
          useSession({
            autoStart: true,
            flashcardMode,
            mode: "flashcard",
            stackKey: "mnemonica",
          }),
        { initialProps: cardOnlyProps }
      );

      answerQuestions(result, 3);
      rerender({ flashcardMode: "neighbor" });

      const { status } = result.current;
      assertPhase(status, "active");
      expect(status.session).toMatchObject({
        flashcardMode: "neighbor",
        questionsCompleted: 0,
      });

      answerQuestions(result, 4);
      act(() => {
        result.current.stopSession();
      });

      const records = savedRecords();
      expect(records).toEqual([
        expect.objectContaining({
          flashcardMode: "cardonly",
          questionsCompleted: 3,
        }),
        expect.objectContaining({
          flashcardMode: "neighbor",
          questionsCompleted: 4,
        }),
      ]);
      const usage = deriveFeatureUsage(records);
      expect(usage.flashcardModes.cardonly).toBe(true);
      expect(usage.flashcardModes.neighbor).toBe(true);
    });

    it("saves the untimed questions as untimed and continues timed after the timer is turned on", () => {
      const { result, rerender } = renderHook(
        ({ timed }: { timed: boolean }) =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
            timed,
          }),
        { initialProps: { timed: false } }
      );

      answerQuestions(result, 3);
      rerender({ timed: true });
      answerQuestions(result, 3);
      act(() => {
        result.current.stopSession();
      });

      const records = savedRecords();
      expect(records).toEqual([
        expect.objectContaining({ questionsCompleted: 3, timed: false }),
        expect.objectContaining({ questionsCompleted: 3, timed: true }),
      ]);
      expect(deriveFeatureUsage(records).timedModes.flashcard).toBe(true);
    });

    it("drops a below-threshold session and restarts under the new sub-mode", () => {
      const { result, rerender } = renderHook(
        ({ flashcardMode }: { flashcardMode: FlashcardMode }) =>
          useSession({
            autoStart: true,
            flashcardMode,
            mode: "flashcard",
            stackKey: "mnemonica",
          }),
        { initialProps: cardOnlyProps }
      );

      answerQuestions(result, 1);
      rerender({ flashcardMode: "numberonly" });

      expect(mockFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.activeSession).toMatchObject({
        flashcardMode: "numberonly",
        questionsCompleted: 0,
      });
    });

    it("does not start a session when the variant changes while idle", () => {
      const { result, rerender } = renderHook(
        ({ flashcardMode }: { flashcardMode: FlashcardMode }) =>
          useSession({
            flashcardMode,
            mode: "flashcard",
            stackKey: "mnemonica",
          }),
        { initialProps: cardOnlyProps }
      );

      rerender({ flashcardMode: "neighbor" });

      expect(result.current.status).toEqual({ phase: "idle" });
    });
  });

  describe("save when the page is hidden", () => {
    let visibility: DocumentVisibilityState;
    let visibilitySpy: { mockRestore: () => void };

    beforeEach(() => {
      visibility = "visible";
      visibilitySpy = vi
        .spyOn(document, "visibilityState", "get")
        .mockImplementation(() => visibility);
    });

    afterEach(() => {
      visibilitySpy.mockRestore();
    });

    // happy-dom ignores the `persisted` init field, so pin it on the event.
    const pageHideEvent = (persisted: boolean) => {
      const event = new PageTransitionEvent("pagehide");
      Object.defineProperty(event, "persisted", { value: persisted });
      return event;
    };

    const setVisibility = (next: DocumentVisibilityState) => {
      visibility = next;
      document.dispatchEvent(new Event("visibilitychange"));
    };

    const answerQuestions = (
      result: { current: ReturnType<typeof useSession> },
      count: number
    ) => {
      for (let i = 0; i < count; i += 1) {
        act(() => {
          result.current.handleAnswer({
            correct: true,
            questionAdvanced: true,
          });
        });
      }
    };

    // Real persistence: only what lands on disk shows one record, counted once.
    // checkpointSession is already the real one (see the vi.mock above).
    beforeEach(() => {
      localStorage.clear();
      mockFinalizeSession.mockImplementation(actualFinalizeSession);
    });

    // clearAllMocks keeps implementations, so restore the default one here.
    afterEach(() => {
      mockFinalizeSession.mockReset();
    });

    const readHistory = (): SessionRecord[] =>
      JSON.parse(localStorage.getItem(SESSION_HISTORY_LSK) ?? "[]");

    const readEntry = () => {
      const stats: AllTimeStats = JSON.parse(
        localStorage.getItem(ALL_TIME_STATS_LSK) ?? "{}"
      );
      return stats["flashcard:mnemonica"];
    };

    // Fails only the history write, so the breadcrumb write still lands.
    const failHistoryWrites = () => {
      const originalSetItem = localStorage.setItem.bind(localStorage);
      return vi
        .spyOn(localStorage, "setItem")
        .mockImplementation((key: string, value: string) => {
          if (key === SESSION_HISTORY_LSK) {
            throw new DOMException("quota exceeded", "QuotaExceededError");
          }
          originalSetItem(key, value);
        });
    };

    it("hide, return, then Stop saves one record with the combined count, counted once", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);
      const sessionId = result.current.activeSession?.id;
      mockEventBusEmit.SESSION_STARTED.mockClear();

      act(() => {
        setVisibility("hidden");
      });

      expect(readHistory()).toHaveLength(1);
      const { status } = result.current;
      assertPhase(status, "active");
      expect(status.session.id).toBe(sessionId);
      expect(status.session.questionsCompleted).toBe(3);
      expect(mockEventBusEmit.SESSION_STARTED).not.toHaveBeenCalled();
      expect(mockEventBusEmit.SESSION_COMPLETED).not.toHaveBeenCalled();

      act(() => {
        setVisibility("visible");
      });
      // A post-return tail under the 3-question minimum still counts.
      answerQuestions(result, 2);
      act(() => {
        result.current.stopSession();
      });

      expect(result.current.status.phase).toBe("summary");
      const history = readHistory();
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({
        id: sessionId,
        questionsCompleted: 5,
      });
      expect(readEntry()).toMatchObject({
        totalQuestions: 5,
        totalSessions: 1,
        totalSuccesses: 5,
      });
      expect(mockEventBusEmit.SESSION_COMPLETED).toHaveBeenCalledOnce();
    });

    it("hide, then the page is killed, leaves one record with the counts at hide time", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 4);

      act(() => {
        setVisibility("hidden");
      });
      // Killed: no further event, no unmount (unmount would finalize).

      expect(readHistory()).toHaveLength(1);
      expect(readHistory()[0]).toMatchObject({ questionsCompleted: 4 });
      expect(readEntry()).toMatchObject({
        totalQuestions: 4,
        totalSessions: 1,
      });
    });

    it("two hides then Stop save one record, counted once", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);
      act(() => {
        setVisibility("hidden");
      });
      act(() => {
        setVisibility("visible");
      });
      answerQuestions(result, 2);
      act(() => {
        setVisibility("hidden");
      });
      act(() => {
        setVisibility("visible");
      });
      answerQuestions(result, 1);
      act(() => {
        result.current.stopSession();
      });

      expect(readHistory()).toHaveLength(1);
      expect(readHistory()[0]).toMatchObject({ questionsCompleted: 6 });
      expect(readEntry()).toMatchObject({
        totalQuestions: 6,
        totalSessions: 1,
      });
    });

    it("saves once when visibilitychange, pagehide and beforeunload all fire for one exit", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);

      act(() => {
        setVisibility("hidden");
        window.dispatchEvent(new Event("pagehide"));
        window.dispatchEvent(new Event("beforeunload"));
      });

      expect(mockFinalizeSession).toHaveBeenCalledOnce();
      expect(readHistory()).toHaveLength(1);
      expect(readEntry()).toMatchObject({
        totalQuestions: 3,
        totalSessions: 1,
      });
    });

    it("does not save a below-threshold open session on hide", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 2);

      act(() => {
        setVisibility("hidden");
      });

      expect(mockFinalizeSession).not.toHaveBeenCalled();
    });

    it("saves a structured session on a mere hide and keeps it running unchanged", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );
      act(() => {
        result.current.startSession({ totalQuestions: 10, type: "structured" });
      });
      answerQuestions(result, 4);
      const before = result.current.activeSession;

      act(() => {
        setVisibility("hidden");
      });
      // Killed here: the structured session is on disk anyway.

      expect(result.current.activeSession).toBe(before);
      expect(readHistory()).toHaveLength(1);
      expect(readHistory()[0]).toMatchObject({
        config: { totalQuestions: 10, type: "structured" },
        questionsCompleted: 4,
      });
      expect(readEntry()).toMatchObject({
        totalQuestions: 4,
        totalSessions: 1,
      });
    });

    it("a structured session saved on hide and then completed is one record, counted once", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );
      act(() => {
        result.current.startSession({ totalQuestions: 5, type: "structured" });
      });
      answerQuestions(result, 3);
      act(() => {
        setVisibility("hidden");
      });
      act(() => {
        setVisibility("visible");
      });
      answerQuestions(result, 2);

      expect(result.current.status.phase).toBe("summary");
      expect(readHistory()).toHaveLength(1);
      expect(readEntry()).toMatchObject({
        totalQuestions: 5,
        totalSessions: 1,
      });
    });

    it("saves a structured session on a pagehide that is not entering bfcache", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );
      act(() => {
        result.current.startSession({ totalQuestions: 10, type: "structured" });
      });
      answerQuestions(result, 4);

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockFinalizeSession).toHaveBeenCalledOnce();
      expect(mockFinalizeSession.mock.calls[0]?.[0]).toMatchObject({
        questionsCompleted: 4,
      });
    });

    it("saves a structured session on a pagehide entering bfcache without ending it", () => {
      const { result } = renderHook(() =>
        useSession({ mode: "flashcard", stackKey: "mnemonica" })
      );
      act(() => {
        result.current.startSession({ totalQuestions: 10, type: "structured" });
      });
      answerQuestions(result, 4);

      act(() => {
        window.dispatchEvent(pageHideEvent(true));
      });

      expect(mockFinalizeSession).not.toHaveBeenCalled();
      expect(readHistory()).toHaveLength(1);
      expect(result.current.status.phase).toBe("active");
    });

    it("keeps a session restored from bfcache open, so Stop saves every answer", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);

      // Leaving the site in the same tab, then pressing Back.
      act(() => {
        window.dispatchEvent(new Event("beforeunload"));
        window.dispatchEvent(pageHideEvent(true));
      });
      answerQuestions(result, 4);
      act(() => {
        result.current.stopSession();
      });

      expect(result.current.status.phase).toBe("summary");
      expect(readHistory()).toEqual([
        expect.objectContaining({ questionsCompleted: 7 }),
      ]);
      expect(readEntry()).toMatchObject({
        totalQuestions: 7,
        totalSessions: 1,
      });
    });

    it("writes nothing back after Reset everything in this tab", () => {
      const { result } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);

      // resetApp: announce, clear, then the reload leaves the page.
      act(() => {
        announceAppReset();
        localStorage.clear();
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockFinalizeSession).not.toHaveBeenCalled();
      expect(localStorage.getItem(SESSION_HISTORY_LSK)).toBeNull();
      expect(localStorage.getItem(ALL_TIME_STATS_LSK)).toBeNull();
    });

    it("writes nothing back when another tab resets after this one saved a checkpoint", () => {
      const { result, unmount } = renderHook(() =>
        useSession({
          autoStart: true,
          mode: "flashcard",
          stackKey: "mnemonica",
        })
      );
      answerQuestions(result, 3);
      act(() => {
        setVisibility("hidden");
      });
      expect(readHistory()).toHaveLength(1);

      // The other tab's localStorage.clear() empties the selected stack, so
      // RequireStack unmounts the page in the same render.
      act(() => {
        localStorage.clear();
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: null,
            storageArea: window.localStorage,
          })
        );
        unmount();
      });

      expect(localStorage.getItem(SESSION_HISTORY_LSK)).toBeNull();
      expect(localStorage.getItem(ALL_TIME_STATS_LSK)).toBeNull();
    });

    it("ends the previous stack's session when its save fails on a stack change", () => {
      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useSession({ autoStart: true, mode: "flashcard", stackKey }),
        { initialProps: { stackKey: "mnemonica" } }
      );
      answerQuestions(result, 3);
      const writes = failHistoryWrites();

      rerender({ stackKey: "aronson" });
      answerQuestions(result, 2);
      writes.mockRestore();
      act(() => {
        result.current.stopSession();
      });

      expect(result.current.status.phase).toBe("idle");
      expect(mockNotificationsShow).toHaveBeenCalledOnce();
      expect(mockNotificationsShow).toHaveBeenCalledWith({
        color: "yellow",
        message: "errors.lastSaveFailed.message",
        title: "errors.lastSaveFailed.title",
      });
      // No Aronson answer was filed under the Mnemonica session.
      expect(readHistory()).toHaveLength(0);
    });

    describe("last-save-failed breadcrumb", () => {
      // Real breadcrumb writes and clears, so the test sees what the next
      // mount would read.
      beforeEach(() => {
        mockWriteBreadcrumb.mockImplementation(
          actualBreadcrumbs.writeLastSaveFailedBreadcrumb
        );
        mockClearBreadcrumbForSession.mockImplementation(
          actualBreadcrumbs.clearLastSaveFailedBreadcrumbForSession
        );
      });

      afterEach(() => {
        mockWriteBreadcrumb.mockReset();
        mockClearBreadcrumbForSession.mockReset();
      });

      const readBreadcrumb = (): unknown =>
        JSON.parse(localStorage.getItem(LAST_SAVE_FAILED_LSK) ?? "null");

      it("clears the breadcrumb of a failed hide save once Stop saves the session", () => {
        const { result } = renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );
        answerQuestions(result, 3);
        const sessionId = result.current.activeSession?.id;
        const writes = failHistoryWrites();

        act(() => {
          setVisibility("hidden");
        });
        writes.mockRestore();

        expect(readBreadcrumb()).toMatchObject({ sessionId });

        act(() => {
          setVisibility("visible");
        });
        act(() => {
          result.current.stopSession();
        });

        expect(result.current.status.phase).toBe("summary");
        expect(readHistory()).toHaveLength(1);
        expect(localStorage.getItem(LAST_SAVE_FAILED_LSK)).toBeNull();
      });

      it("keeps the breadcrumb of a failed hide save when the page is then killed", () => {
        const { result } = renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );
        answerQuestions(result, 3);
        const sessionId = result.current.activeSession?.id;
        const writes = failHistoryWrites();

        act(() => {
          setVisibility("hidden");
        });
        writes.mockRestore();
        // Killed: no further event, no unmount (unmount would finalize).

        expect(readHistory()).toHaveLength(0);
        expect(readBreadcrumb()).toMatchObject({
          reason: "write-failed",
          sessionId,
        });
      });

      it("reports a session lost on a later page change once, not again on the next page", () => {
        mockReadBreadcrumb.mockImplementation(
          actualBreadcrumbs.readLastSaveFailedBreadcrumb
        );
        const first = renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );
        answerQuestions(first.result, 3);
        const writes = failHistoryWrites();

        act(() => {
          setVisibility("hidden");
        });
        act(() => {
          setVisibility("visible");
        });
        // In-app navigation: the cleanup save fails too and shows its toast.
        first.unmount();
        writes.mockRestore();
        expect(mockNotificationsShow).toHaveBeenCalledOnce();

        renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );

        expect(mockNotificationsShow).toHaveBeenCalledOnce();
      });

      it("clears the breadcrumb of a failed hide save once a failed Stop's toast reports the loss", () => {
        const { result } = renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );
        answerQuestions(result, 3);
        const writes = failHistoryWrites();

        act(() => {
          setVisibility("hidden");
        });
        act(() => {
          setVisibility("visible");
        });
        act(() => {
          result.current.stopSession();
        });
        writes.mockRestore();

        expect(mockNotificationsShow).toHaveBeenCalledOnce();
        expect(localStorage.getItem(LAST_SAVE_FAILED_LSK)).toBeNull();
      });

      it("clears the breadcrumb of a failed hide save once starting a new session reports the loss", () => {
        const { result } = renderHook(() =>
          useSession({
            autoStart: true,
            mode: "flashcard",
            stackKey: "mnemonica",
          })
        );
        answerQuestions(result, 3);
        const writes = failHistoryWrites();

        act(() => {
          setVisibility("hidden");
        });
        act(() => {
          setVisibility("visible");
        });
        act(() => {
          result.current.startSession({ type: "open" });
        });
        writes.mockRestore();

        expect(mockNotificationsShow).toHaveBeenCalledOnce();
        expect(mockNotificationsShow).toHaveBeenCalledWith(
          expect.objectContaining({ title: "errors.lastSaveFailed.title" })
        );
        expect(localStorage.getItem(LAST_SAVE_FAILED_LSK)).toBeNull();
      });
    });
  });
});
