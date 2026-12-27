import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FOCUS_POSITIONS_LSK } from "../../constants";
import type { useGameTimer } from "../../hooks/use-game-timer";
import { render } from "../../test-utils";
import { makeSummary } from "../../test-utils/session-factories";
import type { FlashcardMode, NeighborDirection } from "../../types/flashcard";
import type { SessionPhase } from "../../types/session";
import type { PlayingCardPosition } from "../../types/stacks";
import { createDeckPosition, stacks } from "../../types/stacks";
import type { TimerSettings } from "../../types/timer";
import type { ResolvedDirection } from "../../utils/neighbor";

let capturedGameTimerSettings: TimerSettings[] = [];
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
  useGameTimer: vi.fn((options: Parameters<typeof useGameTimer>[0]) => {
    capturedGameTimerSettings.push(options.timerSettings);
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
      FLASHCARD_ANSWER: vi.fn(),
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

const fullLimits = {
  end: createDeckPosition(52),
  start: createDeckPosition(1),
};

interface StackLimitsResult {
  isFullDeck: boolean;
  limits: typeof fullLimits;
  rangeSize: number;
  setLimits: ReturnType<typeof vi.fn>;
}

const limitsResult = (start: number, end: number): StackLimitsResult => ({
  isFullDeck: start === 1 && end === 52,
  limits: { end: createDeckPosition(end), start: createDeckPosition(start) },
  rangeSize: end - start + 1,
  setLimits: vi.fn(),
});

const mockUseStackLimits = vi.fn<() => StackLimitsResult>();

vi.mock("../../hooks/use-stack-limits", () => ({
  useStackLimits: () => mockUseStackLimits(),
}));

interface FlashcardSettingsResult {
  handleDirectionChange: ReturnType<typeof vi.fn>;
  handleModeChange: ReturnType<typeof vi.fn>;
  handleTimerEnabledChange: ReturnType<typeof vi.fn>;
  mode: FlashcardMode;
  neighborDirection: NeighborDirection;
  setTimerDuration: ReturnType<typeof vi.fn>;
  timerSettings: { enabled: boolean; duration: number };
}

const settingsResult = (
  mode: FlashcardMode,
  neighborDirection: NeighborDirection
): FlashcardSettingsResult => ({
  handleDirectionChange: vi.fn(),
  handleModeChange: vi.fn(),
  handleTimerEnabledChange: vi.fn(),
  mode,
  neighborDirection,
  setTimerDuration: vi.fn(),
  timerSettings: { duration: 15, enabled: false },
});

const mockUseFlashcardSettings = vi.fn<() => FlashcardSettingsResult>();

vi.mock("./use-flashcard-settings", () => ({
  useFlashcardSettings: () => mockUseFlashcardSettings(),
}));

let mockDeepLinkPending = false;

vi.mock("../../hooks/use-suggestion-deep-link", () => ({
  tryHandler: () => () => false,
  useSuggestionDeepLink: () => mockDeepLinkPending,
}));

interface CapturedSessionOpts {
  autoStart: boolean;
  focusPositions?: readonly number[];
  stackLimits?: unknown;
}
let capturedSessionOpts: CapturedSessionOpts[] = [];
let mockPhase: "idle" | "summary" = "idle";

vi.mock("../../hooks/use-session", () => ({
  useSession: (opts: CapturedSessionOpts) => {
    capturedSessionOpts.push(opts);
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

interface CapturedRoundProps {
  answerCard: PlayingCardPosition;
  card: PlayingCardPosition;
  resolvedDirection: ResolvedDirection | null;
}
let capturedRoundProps: CapturedRoundProps[] = [];

vi.mock("./flashcard-active-round", () => ({
  FlashcardActiveRound: (props: CapturedRoundProps) => {
    capturedRoundProps.push(props);
    return null;
  },
}));

interface CapturedHeaderProps {
  rangeSize?: number;
  subtitle?: unknown;
}
let capturedHeaderProps: CapturedHeaderProps[] = [];

vi.mock("../../components/training-header", () => ({
  TrainingHeader: (props: CapturedHeaderProps) => {
    capturedHeaderProps.push(props);
    return null;
  },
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

const lastRoundProps = (): CapturedRoundProps => {
  const props = capturedRoundProps.at(-1);
  if (!props) {
    throw new Error("FlashcardActiveRound was not rendered");
  }
  return props;
};

beforeEach(() => {
  capturedRoundProps = [];
  capturedHeaderProps = [];
  capturedSessionOpts = [];
  capturedGameTimerSettings = [];
  mockPhase = "idle";
  mockDeepLinkPending = false;
  mockUseFlashcardSettings.mockReturnValue(settingsResult("neighbor", "after"));
  mockUseStackLimits.mockReturnValue(limitsResult(1, 52));
});

afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe("Flashcard — neighbor mode answer card", () => {
  it("passes the neighbor (not the prompt card) as the answer card", async () => {
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    const { card, answerCard, resolvedDirection } = lastRoundProps();
    expect(resolvedDirection).toBe("after");
    const expectedIndex = card.index === 52 ? 1 : card.index + 1;
    expect(answerCard.index).toBe(expectedIndex);
    expect(answerCard.index).not.toBe(card.index);
    expect(stacks.mnemonica.order[answerCard.index - 1]).toBe(answerCard.card);
  });

  it("does not crash when limits narrow past the on-screen card (F5 regression)", async () => {
    mockUseStackLimits.mockReturnValue(limitsResult(40, 52));
    const { Flashcard } = await import("./flashcard");
    const { rerender } = render(<Flashcard />);

    const before = lastRoundProps();
    expect(before.card.index).toBeGreaterThanOrEqual(40);

    mockUseStackLimits.mockReturnValue(limitsResult(1, 10));
    expect(() => rerender(<Flashcard />)).not.toThrow();

    const after = lastRoundProps();
    expect(after.card.index).toBeGreaterThanOrEqual(1);
    expect(after.card.index).toBeLessThanOrEqual(10);
    expect(after.answerCard.index).toBeGreaterThanOrEqual(1);
    expect(after.answerCard.index).toBeLessThanOrEqual(10);
  });
});

describe("Flashcard — session auto-start vs deep link", () => {
  it("passes autoStart=false to useSession while a ?try= deep link is pending", async () => {
    mockDeepLinkPending = true;
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    expect(capturedSessionOpts.length).toBeGreaterThan(0);
    for (const opts of capturedSessionOpts) {
      expect(opts.autoStart).toBe(false);
    }
  });

  it("passes autoStart=true to useSession when no deep link is pending", async () => {
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    expect(capturedSessionOpts.length).toBeGreaterThan(0);
    for (const opts of capturedSessionOpts) {
      expect(opts.autoStart).toBe(true);
    }
  });
});

describe("Flashcard — focus list", () => {
  const focusList = [23, 24, 28, 29, 30, 31, 42];

  it("trains the stack's focus list in place of the range and says so", async () => {
    mockUseFlashcardSettings.mockReturnValue(
      settingsResult("cardonly", "after")
    );
    mockUseStackLimits.mockReturnValue(limitsResult(1, 13));
    localStorage.setItem(
      `${FOCUS_POSITIONS_LSK}-mnemonica`,
      JSON.stringify(focusList)
    );
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    expect(focusList).toContain(lastRoundProps().card.index);
    const header = capturedHeaderProps.at(-1);
    expect(header?.rangeSize).toBe(7);
    expect(header?.subtitle).toBe("Position mode · Focus: 7 positions");
    expect(capturedSessionOpts.at(-1)).toMatchObject({
      focusPositions: focusList,
    });
    expect(capturedSessionOpts.at(-1)).not.toHaveProperty("stackLimits");
  });
});

describe("Flashcard — timer behind the session summary", () => {
  const timedSettings = (): FlashcardSettingsResult => ({
    ...settingsResult("bothmodes", "after"),
    timerSettings: { duration: 15, enabled: true },
  });

  it("runs the question timer while no summary is open", async () => {
    mockUseFlashcardSettings.mockReturnValue(timedSettings());
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    expect(capturedGameTimerSettings.at(-1)).toEqual({
      duration: 15,
      enabled: true,
    });
  });

  it("stops the question timer while the session summary is open", async () => {
    mockUseFlashcardSettings.mockReturnValue(timedSettings());
    mockPhase = "summary";
    const { Flashcard } = await import("./flashcard");
    render(<Flashcard />);

    expect(capturedGameTimerSettings.at(-1)).toEqual({
      duration: 15,
      enabled: false,
    });
  });
});
