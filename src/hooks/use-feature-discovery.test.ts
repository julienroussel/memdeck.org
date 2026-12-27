import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DISCOVERY_SNOOZE_SESSIONS, FEATURE_DISCOVERY_LSK } from "../constants";
import { createGatedSetterMock } from "../test-utils/mock-local-db-setter";
import type { FeatureDiscoveryState } from "../types/discovery";
import type { FlashcardMode } from "../types/flashcard";
import type { SessionRecord } from "../types/session";
import type { SpotCheckMode } from "../types/spot-check";
import { useFeatureDiscovery } from "./use-feature-discovery";

type BaseFields = Omit<Extract<SessionRecord, { mode: "acaan" }>, "mode">;

const base = (id: string): BaseFields => ({
  accuracy: 0.8,
  bestStreak: 5,
  config: { type: "open" },
  durationSeconds: 300,
  endedAt: "2026-01-01T00:05:00.000Z",
  fails: 2,
  id,
  questionsCompleted: 10,
  stackKey: "mnemonica",
  startedAt: "2026-01-01T00:00:00.000Z",
  successes: 8,
});

const flashcard = (
  id: string,
  flashcardMode?: FlashcardMode
): SessionRecord => ({
  ...base(id),
  flashcardMode,
  mode: "flashcard",
});

const spotcheck = (
  id: string,
  spotCheckMode?: SpotCheckMode
): SessionRecord => ({
  ...base(id),
  mode: "spotcheck",
  spotCheckMode,
});

const distance = (id: string): SessionRecord => ({
  ...base(id),
  distanceConvention: "cyclic",
  distanceMode: "compute",
  mode: "distance",
});

const acaan = (id: string): SessionRecord => ({ ...base(id), mode: "acaan" });

let mockHistory: SessionRecord[] = [];
vi.mock("./use-session-history", () => ({
  useSessionHistory: () => ({ history: mockHistory }),
}));

const mockGetGlobalStats = vi.fn();
vi.mock("./use-all-time-stats", () => ({
  useAllTimeStats: () => ({ getGlobalStats: mockGetGlobalStats }),
}));

const mockTrackAccepted = vi.fn();
const mockTrackDismissed = vi.fn();
vi.mock("../services/analytics", () => ({
  analytics: {
    trackFeatureSuggestionAccepted: (...args: unknown[]) =>
      mockTrackAccepted(...args),
    trackFeatureSuggestionDismissed: (...args: unknown[]) =>
      mockTrackDismissed(...args),
  },
}));

vi.mock("../utils/localstorage-telemetry", () => ({
  handleLocalDbWriteFailed: vi.fn(),
  reportLocalDbCorruption: vi.fn(),
}));

let discoveryState: FeatureDiscoveryState = { dismissed: [], snoozedUntil: 0 };
let shareDismissed = false;
let setterSucceeds = true;
// `unknown` so the mock fits `useLocalDb`'s `UseLocalDbSetter<unknown>` slot and
// a recorded updater narrows via `typeof === "function"`.
const mockSetState = createGatedSetterMock<unknown>(() => setterSucceeds);

vi.mock("../utils/localstorage", () => ({ useLocalDb: vi.fn() }));
const { useLocalDb } = await import("../utils/localstorage");
const mockedUseLocalDb = vi.mocked(useLocalDb);

const stats = (totalSessions: number) => ({
  globalBestStreak: 0,
  totalFails: 0,
  totalQuestions: 0,
  totalSessions,
  totalSuccesses: 0,
});

beforeEach(() => {
  mockHistory = [flashcard("1", "cardonly")];
  discoveryState = { dismissed: [], snoozedUntil: 0 };
  shareDismissed = false;
  setterSucceeds = true;
  mockTrackAccepted.mockReset();
  mockTrackDismissed.mockReset();
  mockSetState.mockClear();
  // ≥ DISCOVERY_MIN_SESSIONS (3) but < SHARE_NUDGE_MIN_SESSIONS (5).
  mockGetGlobalStats.mockReturnValue(stats(4));
  mockedUseLocalDb.mockImplementation((key) =>
    key === FEATURE_DISCOVERY_LSK
      ? [discoveryState, mockSetState, vi.fn()]
      : [shareDismissed, vi.fn(), vi.fn()]
  );
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("useFeatureDiscovery", () => {
  it("returns null below the minimum session count", () => {
    mockGetGlobalStats.mockReturnValue(stats(2));

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion).toBeNull();
  });

  it("suggests the highest-priority untried whole mode for a flashcard-only user", () => {
    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion?.id).toBe("mode-spotcheck");
  });

  it("prioritizes a variant of the most-used mode once whole modes are tried", () => {
    mockHistory = [
      flashcard("1", "cardonly"),
      spotcheck("2", "missing"),
      acaan("3"),
      distance("4"),
      distance("5"),
      distance("6"),
    ];

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion?.id).toBe("distance-apply");
  });

  it("surfaces a timed suggestion once whole modes and variants are exhausted", () => {
    // The flashcard/spotcheck most-used tie breaks to TRAINING_MODES order.
    mockHistory = [
      flashcard("1", "numberonly"),
      flashcard("2", "neighbor"),
      spotcheck("3", "swapped"),
      spotcheck("4", "moved"),
      {
        ...base("5"),
        distanceConvention: "signed",
        distanceMode: "apply",
        mode: "distance",
      },
      acaan("6"),
    ];

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion?.id).toBe("flashcard-timed");
  });

  it("suppresses suggestions while snoozed and resumes afterward", () => {
    discoveryState = { dismissed: [], snoozedUntil: 6 };
    const snoozed = renderHook(() => useFeatureDiscovery());
    expect(snoozed.result.current.nextSuggestion).toBeNull();

    discoveryState = { dismissed: [], snoozedUntil: 4 };
    const resumed = renderHook(() => useFeatureDiscovery());
    expect(resumed.result.current.nextSuggestion).not.toBeNull();
  });

  it("never resurfaces a retired suggestion", () => {
    discoveryState = { dismissed: ["mode-spotcheck"], snoozedUntil: 0 };

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion?.id).toBe("mode-distance");
  });

  it("stays silent while the share nudge is pending", () => {
    mockGetGlobalStats.mockReturnValue(stats(5));
    shareDismissed = false;

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion).toBeNull();
  });

  it("surfaces a suggestion once the share nudge is dismissed at its threshold", () => {
    mockGetGlobalStats.mockReturnValue(stats(5));
    shareDismissed = true;

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion).not.toBeNull();
  });

  it("returns null when every suggestion has been retired", () => {
    discoveryState = {
      dismissed: [
        "mode-spotcheck",
        "mode-distance",
        "mode-acaan",
        "flashcard-numberonly",
        "flashcard-neighbor",
        "spotcheck-swapped",
        "spotcheck-moved",
        "distance-apply",
        "distance-signed",
        "flashcard-timed",
        "spotcheck-timed",
        "distance-timed",
        "acaan-timed",
      ],
      snoozedUntil: 0,
    };

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion).toBeNull();
  });

  it("orders by catalog index when there is no most-used mode", () => {
    // History and totalSessions are separate stores, so this leaves
    // mostUsedMode null with a non-zero session count.
    mockHistory = [];

    const { result } = renderHook(() => useFeatureDiscovery());

    expect(result.current.nextSuggestion?.id).toBe("mode-spotcheck");
  });

  it("restricts to the completed record's mode on the post-session surface", () => {
    // Unrestricted, the pick would be "mode-spotcheck".
    const { result } = renderHook(() =>
      useFeatureDiscovery({ completedRecord: flashcard("done", "cardonly") })
    );

    expect(result.current.nextSuggestion?.id).toBe("flashcard-numberonly");
  });

  it("does not re-suggest the variant just completed (fresh usage via completedRecord)", () => {
    mockHistory = [flashcard("1", "cardonly")];

    const { result } = renderHook(() =>
      useFeatureDiscovery({ completedRecord: flashcard("done", "numberonly") })
    );

    expect(result.current.nextSuggestion?.id).not.toBe("flashcard-numberonly");
    expect(result.current.nextSuggestion?.id).toBe("flashcard-neighbor");
  });

  it("suggests the timed nudge for a completed mode with no sub-variants (ACAAN)", () => {
    const { result } = renderHook(() =>
      useFeatureDiscovery({ completedRecord: acaan("done") })
    );

    expect(result.current.nextSuggestion?.id).toBe("acaan-timed");
  });

  it("returns null when the completed mode has no remaining same-mode suggestion", () => {
    const { result } = renderHook(() =>
      useFeatureDiscovery({
        completedRecord: { ...acaan("done"), timed: true },
      })
    );

    expect(result.current.nextSuggestion).toBeNull();
  });

  it("does not duplicate an already-retired id when accepting again", () => {
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.accept("mode-spotcheck", "home");
    });

    const updater = mockSetState.mock.calls[0]?.[0];
    if (typeof updater !== "function") {
      throw new Error("expected an updater function");
    }
    expect(updater({ dismissed: ["mode-spotcheck"], snoozedUntil: 0 })).toEqual(
      {
        dismissed: ["mode-spotcheck"],
        snoozedUntil: 0,
      }
    );
  });

  it("retires the suggestion and tracks acceptance on a successful write", () => {
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.accept("mode-spotcheck", "home");
    });

    expect(mockSetState).toHaveBeenCalledWith(expect.any(Function), {
      onSuccess: expect.any(Function),
    });
    const updater = mockSetState.mock.calls[0]?.[0];
    if (typeof updater !== "function") {
      throw new Error("expected an updater function");
    }
    expect(updater({ dismissed: [], snoozedUntil: 0 })).toEqual({
      dismissed: ["mode-spotcheck"],
      snoozedUntil: 0,
    });
    expect(mockTrackAccepted).toHaveBeenCalledWith("mode-spotcheck", "home");
  });

  it("snoozes the surface and tracks dismissal", () => {
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.dismiss("mode-spotcheck", "home");
    });

    const updater = mockSetState.mock.calls[0]?.[0];
    if (typeof updater !== "function") {
      throw new Error("expected an updater function");
    }
    expect(updater({ dismissed: [], snoozedUntil: 0 })).toEqual({
      dismissed: ["mode-spotcheck"],
      snoozedUntil: 4 + DISCOVERY_SNOOZE_SESSIONS,
    });
    expect(mockTrackDismissed).toHaveBeenCalledWith("mode-spotcheck", "home");
  });

  it("does not duplicate an already-retired id when dismissing again", () => {
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.dismiss("mode-spotcheck", "home");
    });

    const updater = mockSetState.mock.calls[0]?.[0];
    if (typeof updater !== "function") {
      throw new Error("expected an updater function");
    }
    expect(updater({ dismissed: ["mode-spotcheck"], snoozedUntil: 0 })).toEqual(
      {
        dismissed: ["mode-spotcheck"],
        snoozedUntil: 4 + DISCOVERY_SNOOZE_SESSIONS,
      }
    );
  });

  it("does not track analytics when the write fails", () => {
    setterSucceeds = false;
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.accept("mode-spotcheck", "home");
    });

    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(mockTrackAccepted).not.toHaveBeenCalled();
  });

  it("does not track dismissal analytics when the write fails", () => {
    setterSucceeds = false;
    const { result } = renderHook(() => useFeatureDiscovery());

    act(() => {
      result.current.dismiss("mode-spotcheck", "home");
    });

    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(mockTrackDismissed).not.toHaveBeenCalled();
  });

  it("reports exploredCount over the catalog and a fixed totalCount", () => {
    mockHistory = [flashcard("1", "neighbor"), spotcheck("2", "swapped")];

    const { result } = renderHook(() => useFeatureDiscovery());

    // mode-spotcheck, flashcard-neighbor and spotcheck-swapped; both sessions
    // are untimed.
    expect(result.current.exploredCount).toBe(3);
    expect(result.current.totalCount).toBe(13);
  });
});
