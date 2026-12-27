import { notifications } from "@mantine/notifications";
import { act, renderHook } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "../services/analytics";
import { eventBus } from "../services/event-bus";
import {
  makeActiveSession,
  makeSummary,
} from "../test-utils/session-factories";
import type { ActiveSession, SessionPhase } from "../types/session";
import type { StackKey } from "../types/stacks";
import { announceAppReset } from "../utils/app-reset";
import {
  clearLastSaveFailedBreadcrumbForSession,
  writeLastSaveFailedBreadcrumb,
} from "../utils/session-breadcrumbs";
import type {
  OnSaveFailure,
  TryFinalizeSessionResult,
  TrySaveCheckpointResult,
} from "./use-session";
import { useSessionAutoSave } from "./use-session-auto-save";

vi.mock("../services/analytics", () => ({
  analytics: {
    trackError: vi.fn(),
  },
}));

vi.mock("../utils/session-breadcrumbs", () => ({
  clearLastSaveFailedBreadcrumbForSession: vi.fn(),
  writeLastSaveFailedBreadcrumb: vi.fn(),
}));

vi.mock("@mantine/notifications", () => ({
  notifications: {
    show: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Test harness — wraps useSessionAutoSave with real React state/refs so we
// can inspect phase transitions from the outside.
// ---------------------------------------------------------------------------

type HarnessProps = {
  stackKey: StackKey;
  initialPhase: SessionPhase;
  tryFinalizeSession: (session: ActiveSession) => TryFinalizeSessionResult;
  requestFinalization?: (
    session: ActiveSession,
    onFailure: OnSaveFailure
  ) => void;
  trySaveCheckpoint?: (session: ActiveSession) => TrySaveCheckpointResult;
  discardSession?: () => void;
};

// Module-level so the default keeps one identity across renders: the listener
// effect depends on it, and a fresh mock per render would re-run its cleanup.
const defaultTrySaveCheckpoint =
  vi.fn<(session: ActiveSession) => TrySaveCheckpointResult>();
const defaultDiscardSession = vi.fn<() => void>();

// happy-dom ignores the `persisted` init field, so pin it on the event.
const pageHideEvent = (persisted: boolean) => {
  const event = new PageTransitionEvent("pagehide");
  Object.defineProperty(event, "persisted", { value: persisted });
  return event;
};

const useTestHarness = ({
  stackKey,
  initialPhase,
  tryFinalizeSession,
  requestFinalization,
  trySaveCheckpoint,
  discardSession,
}: HarnessProps) => {
  const [status, setStatus] = useState<SessionPhase>(initialPhase);
  const statusRef = useRef<SessionPhase>(status);
  statusRef.current = status;

  useSessionAutoSave({
    discardSession: discardSession ?? defaultDiscardSession,
    requestFinalization: requestFinalization ?? vi.fn(),
    setStatus,
    stackKey,
    statusRef,
    tryFinalizeSession,
    trySaveCheckpoint: trySaveCheckpoint ?? defaultTrySaveCheckpoint,
  });

  return { status, statusRef };
};

describe("useSessionAutoSave", () => {
  const mockSummary = makeSummary();
  const mockTryFinalizeSession =
    vi.fn<(session: ActiveSession) => TryFinalizeSessionResult>();

  beforeEach(() => {
    mockTryFinalizeSession.mockReset();
    mockTryFinalizeSession.mockReturnValue({
      status: "finalized",
      summary: mockSummary,
    });
    vi.mocked(analytics.trackError).mockClear();
    vi.mocked(writeLastSaveFailedBreadcrumb).mockClear();
    vi.mocked(clearLastSaveFailedBreadcrumbForSession).mockClear();
    vi.mocked(notifications.show).mockClear();
    defaultDiscardSession.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // Auto-save on stack change
  // -----------------------------------------------------------------------

  describe("auto-save on stack change", () => {
    it("requests finalization when stack changes and session meets minimum threshold", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });
      const mockRequestFinalization = vi.fn();

      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            requestFinalization: mockRequestFinalization,
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      // Stack-change auto-save routes through requestFinalization so the
      // flush effect can surface save failures as a Mantine notification.
      expect(mockRequestFinalization).toHaveBeenCalledWith(
        activeSession,
        "end"
      );
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      // The hook itself does not transition to "summary" — the parent's flush
      // effect does that. Phase stays active here.
      expect(result.current.status.phase).toBe("active");
    });

    it("resets to idle when stack changes and active session is below minimum threshold", () => {
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 1,
      });

      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status).toEqual({ phase: "idle" });
    });

    it("does nothing when the stack key does not change", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "mnemonica" });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status.phase).toBe("active");
    });

    it("does nothing when stack changes but phase is idle", () => {
      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "idle" },
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status.phase).toBe("idle");
    });

    it("does nothing when stack changes but phase is summary", () => {
      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "summary", summary: mockSummary },
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status.phase).toBe("summary");
    });

    it("keeps phase as active after requesting finalization on stack change", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });
      const mockRequestFinalization = vi.fn();

      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            requestFinalization: mockRequestFinalization,
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockRequestFinalization).toHaveBeenCalledWith(
        activeSession,
        "end"
      );
      // The hook does not flip phase away from active; that is the parent's
      // flush effect's job (which also handles persistence-failure rollback).
      expect(result.current.status.phase).toBe("active");
    });

    it("requests finalization for a structured session with 1 question completed on stack change", () => {
      const activeSession = makeActiveSession({
        config: { totalQuestions: 10, type: "structured" },
        questionsCompleted: 1,
      });
      const mockRequestFinalization = vi.fn();

      const { rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            requestFinalization: mockRequestFinalization,
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockRequestFinalization).toHaveBeenCalledWith(
        activeSession,
        "end"
      );
    });

    it("resets to idle for open session with exactly 2 questions on stack change", () => {
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 2,
      });

      const { result, rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status).toEqual({ phase: "idle" });
    });

    it("requests finalization for open session with exactly 3 questions on stack change", () => {
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 3,
      });
      const mockRequestFinalization = vi.fn();

      const { rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            requestFinalization: mockRequestFinalization,
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      rerender({ stackKey: "aronson" });

      expect(mockRequestFinalization).toHaveBeenCalledWith(
        activeSession,
        "end"
      );
    });
  });

  // -----------------------------------------------------------------------
  // Auto-save on a pagehide that leaves the page
  // -----------------------------------------------------------------------

  describe("auto-save on a pagehide that leaves the page", () => {
    it("does not save on beforeunload, which also fires before the page enters bfcache", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });
      const trySaveCheckpoint = vi
        .fn<(session: ActiveSession) => TrySaveCheckpointResult>()
        .mockReturnValue({ status: "saved" });

      const { result } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint,
        })
      );

      act(() => {
        window.dispatchEvent(new Event("beforeunload"));
        window.dispatchEvent(pageHideEvent(true));
      });

      // Restored from bfcache, the session must still be open for Stop.
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(trySaveCheckpoint).toHaveBeenCalledOnce();
      expect(result.current.status).toEqual({
        phase: "active",
        session: activeSession,
      });
    });

    it("finalizes the session when the page is really leaving", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockTryFinalizeSession).toHaveBeenCalledWith(activeSession);
    });

    it("does not finalize on leaving when session is below threshold", () => {
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 1,
      });

      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });

    it("does not finalize on leaving when phase is idle", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "idle" },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });

    it("does not finalize on leaving when phase is summary", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "summary", summary: mockSummary },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });

    it("finalizes the session at most once when leaving races a queued stack-change finalization", () => {
      // Realistic interleaving:
      //   1. User changes stackKey → `requestFinalization` is queued for the
      //      parent's flush effect.
      //   2. User closes the tab BEFORE that flush effect runs → `pagehide`
      //      fires and the synchronous `tryFinalizeSession` path runs.
      //   3. In production, `use-session.ts`'s `finalizedIdsRef` dedupes and
      //      the second attempt returns `{ status: "duplicate" }` so the
      //      session is finalized exactly once and no double observability
      //      fires (no double trackError, no double breadcrumb).
      //
      // The harness can't reproduce React's effect/microtask scheduling
      // verbatim — `renderHook` flushes effects synchronously on rerender, so
      // step 2 unavoidably runs AFTER `requestFinalization` has been observed.
      // What we CAN verify is the contract: across both events combined, the
      // hook routes through the dedup-aware persistence layer such that the
      // second call is observed as a no-op (`duplicate`) and no spurious
      // error tracking / breadcrumb / notification fires. A regression that
      // decoupled the two refs (e.g., per-path id tracking) would either
      // double-finalize (trackError fires) or surface a write-failed on the
      // duplicate (breadcrumb fires) — both are asserted against here.
      const activeSession = makeActiveSession({ questionsCompleted: 5 });
      const finalizedIds = new Set<string>();
      const mockRequestFinalization = vi.fn((session: ActiveSession) => {
        // Mirror production: requestFinalization eventually persists via the
        // same path that updates `finalizedIdsRef`, so a subsequent
        // tryFinalizeSession on the same id sees it as already finalized.
        finalizedIds.add(session.id);
      });
      mockTryFinalizeSession.mockImplementation((session: ActiveSession) => {
        if (finalizedIds.has(session.id)) {
          return { status: "duplicate" };
        }
        finalizedIds.add(session.id);
        return { status: "finalized", summary: mockSummary };
      });

      const { rerender } = renderHook(
        ({ stackKey }: { stackKey: StackKey }) =>
          useTestHarness({
            initialPhase: { phase: "active", session: activeSession },
            requestFinalization: mockRequestFinalization,
            stackKey,
            tryFinalizeSession: mockTryFinalizeSession,
          }),
        { initialProps: { stackKey: "mnemonica" } }
      );

      // Step 1: stack change queues requestFinalization.
      rerender({ stackKey: "aronson" });
      expect(mockRequestFinalization).toHaveBeenCalledTimes(1);
      expect(mockRequestFinalization).toHaveBeenCalledWith(
        activeSession,
        "end"
      );

      // Step 2: the page leaves before any further flush.
      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      // Contract: across both paths the session is finalized at most once.
      // The synchronous page-exit path may or may not invoke
      // tryFinalizeSession (depending on internal ordering), but if it does,
      // the second invocation must observe a `duplicate` status — never a
      // fresh `finalized` and never a `write-failed`.
      const finalizeCalls = mockTryFinalizeSession.mock.calls.length;
      expect(finalizeCalls).toBeLessThanOrEqual(1);
      const finalizedResults = mockTryFinalizeSession.mock.results;
      const freshFinalizes = finalizedResults.filter(
        (r) => r.type === "return" && r.value.status === "finalized"
      );
      expect(freshFinalizes).toHaveLength(0);
      // No double observability: no error tracked, no breadcrumb written.
      expect(analytics.trackError).not.toHaveBeenCalled();
      expect(writeLastSaveFailedBreadcrumb).not.toHaveBeenCalled();
      // The session id was recorded exactly once across both paths.
      expect(finalizedIds.size).toBe(1);
    });
  });

  // -----------------------------------------------------------------------
  // Auto-save on unmount
  // -----------------------------------------------------------------------

  describe("auto-save on unmount", () => {
    it("finalizes session on unmount when session meets threshold", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(mockTryFinalizeSession).toHaveBeenCalledWith(activeSession);
    });

    it("does not finalize on unmount when session is below threshold", () => {
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 1,
      });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });

    it("does not finalize on unmount when phase is idle", () => {
      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "idle" },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });
  });

  // -----------------------------------------------------------------------
  // Observability for unmount and page-exit write failures
  // -----------------------------------------------------------------------

  describe("observability on unmount and page exit", () => {
    it("emits analytics.trackError when tryFinalizeSession returns write-failed on unmount", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(analytics.trackError).toHaveBeenCalledOnce();
      const [trackErrorCall] = vi.mocked(analytics.trackError).mock.calls;
      if (!trackErrorCall) {
        throw new Error("Expected trackError to be called");
      }
      const [error, context] = trackErrorCall;
      expect(error).toBeInstanceOf(Error);
      // `name` IS GA's `action` dimension — the discriminator the consolidation
      // exists to set. write-failed shares the LocalDbWriteFailed bucket with
      // useLocalDb's write path.
      expect(error.name).toBe("LocalDbWriteFailed");
      expect(error.message).toBe("reason=write-failed");
      // Cleanup path on internal-navigation unmount uses the :cleanup context
      // so triage can split it from real page-exit failures.
      expect(context).toBe("useSessionAutoSave:cleanup");
    });

    it("emits analytics.trackError with corrupt reason when on-disk state is inconsistent", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "corrupt",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(analytics.trackError).toHaveBeenCalledOnce();
      const error = vi.mocked(analytics.trackError).mock.calls[0]?.[0];
      if (!error) {
        throw new Error("Expected trackError to be called with an error");
      }
      // corrupt = two failed writes (stats write + history rollback), so it
      // also lands in the LocalDbWriteFailed bucket.
      expect(error.name).toBe("LocalDbWriteFailed");
      expect(error.message).toBe("reason=corrupt");
    });

    it("does NOT emit analytics.trackError when tryFinalizeSession returns duplicate", () => {
      mockTryFinalizeSession.mockReturnValue({ status: "duplicate" });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(analytics.trackError).not.toHaveBeenCalled();
    });

    it("does NOT emit analytics.trackError on a successful finalize", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(analytics.trackError).not.toHaveBeenCalled();
    });

    it("writes the breadcrumb and reports to GA when the leaving save returns write-failed", () => {
      // A page that is leaving cannot show a notification, so the hook
      // persists a breadcrumb for the next session start to surface.
      mockTryFinalizeSession.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });

      expect(writeLastSaveFailedBreadcrumb).toHaveBeenCalledOnce();
      expect(writeLastSaveFailedBreadcrumb).toHaveBeenCalledWith(
        "write-failed",
        activeSession.id
      );
      // The :pageHidden context string is the load-bearing GA discriminator
      // that splits page-exit failures from the :cleanup path. Assert it here
      // so a regression that swaps/drops it on this branch fails a test; the
      // :cleanup path asserts the symmetric thing in the observability suite.
      expect(analytics.trackError).toHaveBeenCalledOnce();
      const [trackErrorCall] = vi.mocked(analytics.trackError).mock.calls;
      if (!trackErrorCall) {
        throw new Error("Expected trackError to be called");
      }
      const [error, context] = trackErrorCall;
      expect(error.name).toBe("LocalDbWriteFailed");
      expect(error.message).toBe("reason=write-failed");
      expect(context).toBe("useSessionAutoSave:pageHidden");
    });

    it("does NOT write the last-save-failed breadcrumb on the React-cleanup path even on write-failed", () => {
      // Internal-navigation unmount: the app is still alive and the cleanup
      // path shows a Mantine notification synchronously instead. Writing the
      // breadcrumb here would cause useSession's next mount to show a SECOND
      // notification for the same failure — see the production comment.
      mockTryFinalizeSession.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(writeLastSaveFailedBreadcrumb).not.toHaveBeenCalled();
    });

    it("clears the breadcrumb a failed hide save left once the cleanup toast reports the loss", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(notifications.show).toHaveBeenCalledOnce();
      expect(clearLastSaveFailedBreadcrumbForSession).toHaveBeenCalledWith(
        activeSession.id
      );
    });

    it("shows a yellow Mantine notification saying the session was discarded on the React-cleanup path", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(notifications.show).toHaveBeenCalledOnce();
      const call = vi.mocked(notifications.show).mock.calls[0]?.[0];
      if (!call) {
        throw new Error("Expected notifications.show to be called");
      }
      expect(call.color).toBe("yellow");
      // i18n is initialised in vitest.setup.ts, so `t` returns the resolved
      // English string for the lastSaveFailed title key: the session is gone,
      // so the copy must not invite a retry of Stop.
      expect(call.title).toBe("Last session wasn't saved");
    });

    it("shows a red Mantine notification with the storage-corrupt title when reason is corrupt", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "corrupt",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(notifications.show).toHaveBeenCalledOnce();
      const call = vi.mocked(notifications.show).mock.calls[0]?.[0];
      if (!call) {
        throw new Error("Expected notifications.show to be called");
      }
      expect(call.color).toBe("red");
      // i18n-resolved English string for errors.sessionStorageCorrupt.title.
      expect(call.title).toBe("Stored data looks corrupted");
    });

    it("shows a red Mantine notification when reason is corrupt-prior-state", () => {
      mockTryFinalizeSession.mockReturnValue({
        reason: "corrupt-prior-state",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(notifications.show).toHaveBeenCalledOnce();
      const call = vi.mocked(notifications.show).mock.calls[0]?.[0];
      if (!call) {
        throw new Error("Expected notifications.show to be called");
      }
      expect(call.color).toBe("red");
      // i18n-resolved English string for errors.sessionStorageCorrupt.title.
      expect(call.title).toBe("Stored data looks corrupted");
    });
  });

  // -----------------------------------------------------------------------
  // Auto-save when the page is hidden
  // -----------------------------------------------------------------------

  describe("auto-save when the page is hidden", () => {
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

    const hidePage = () => {
      visibility = "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    };

    const mockTrySaveCheckpoint =
      vi.fn<(session: ActiveSession) => TrySaveCheckpointResult>();

    beforeEach(() => {
      mockTrySaveCheckpoint.mockReset();
      mockTrySaveCheckpoint.mockReturnValue({ status: "saved" });
    });

    it("checkpoints an open session on hide and keeps it running unchanged", () => {
      const startedSpy = vi.spyOn(eventBus.emit, "SESSION_STARTED");
      const activeSession = makeActiveSession({
        config: { type: "open" },
        questionsCompleted: 5,
        successes: 4,
      });

      const { result } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        hidePage();
      });

      expect(mockTrySaveCheckpoint).toHaveBeenCalledWith(activeSession);
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      // No continuation session: same id, same counters, no new start event.
      expect(result.current.status).toEqual({
        phase: "active",
        session: activeSession,
      });
      expect(startedSpy).not.toHaveBeenCalled();
    });

    it("ignores a visibilitychange back to visible", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });

      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(mockTrySaveCheckpoint).not.toHaveBeenCalled();
    });

    it("keeps the session unchanged when the hide save is a duplicate", () => {
      mockTrySaveCheckpoint.mockReturnValue({ status: "duplicate" });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { result } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        hidePage();
      });

      expect(result.current.status).toEqual({
        phase: "active",
        session: activeSession,
      });
      expect(analytics.trackError).not.toHaveBeenCalled();
    });

    it("writes the breadcrumb and reports with the pageHidden context when the hide save fails", () => {
      mockTrySaveCheckpoint.mockReturnValue({
        reason: "write-failed",
        status: "write-failed",
      });
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      const { result } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        hidePage();
      });

      expect(writeLastSaveFailedBreadcrumb).toHaveBeenCalledWith(
        "write-failed",
        activeSession.id
      );
      const context = vi.mocked(analytics.trackError).mock.calls[0]?.[1];
      expect(context).toBe("useSessionAutoSave:pageHidden");
      expect(result.current.status).toEqual({
        phase: "active",
        session: activeSession,
      });
    });

    it("checkpoints a structured session on hide", () => {
      const activeSession = makeActiveSession({
        config: { totalQuestions: 10, type: "structured" },
        questionsCompleted: 5,
      });

      const { result } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        hidePage();
      });

      expect(mockTrySaveCheckpoint).toHaveBeenCalledWith(activeSession);
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
      expect(result.current.status).toEqual({
        phase: "active",
        session: activeSession,
      });
    });

    it("checkpoints on a pagehide entering bfcache and finalizes on one that is not", () => {
      const activeSession = makeActiveSession({ questionsCompleted: 5 });

      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "active", session: activeSession },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
          trySaveCheckpoint: mockTrySaveCheckpoint,
        })
      );

      act(() => {
        window.dispatchEvent(pageHideEvent(true));
      });
      expect(mockTrySaveCheckpoint).toHaveBeenCalledOnce();
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();

      act(() => {
        window.dispatchEvent(pageHideEvent(false));
      });
      expect(mockTryFinalizeSession).toHaveBeenCalledWith(activeSession);
      expect(mockTrySaveCheckpoint).toHaveBeenCalledOnce();
    });

    it("removes the visibilitychange and pagehide listeners on unmount", () => {
      const documentSpy = vi.spyOn(document, "removeEventListener");
      const windowSpy = vi.spyOn(window, "removeEventListener");

      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "idle" },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();

      expect(documentSpy).toHaveBeenCalledWith(
        "visibilitychange",
        expect.any(Function)
      );
      expect(windowSpy).toHaveBeenCalledWith("pagehide", expect.any(Function));
    });
  });

  // -----------------------------------------------------------------------
  // "Reset everything", in this tab or another
  // -----------------------------------------------------------------------

  describe("app reset", () => {
    const clearFromOtherTab = () =>
      new StorageEvent("storage", {
        key: null,
        storageArea: window.localStorage,
      });

    it("discards the session when this tab announces a reset", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: {
            phase: "active",
            session: makeActiveSession({ questionsCompleted: 5 }),
          },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        announceAppReset();
      });

      expect(defaultDiscardSession).toHaveBeenCalledOnce();
      expect(mockTryFinalizeSession).not.toHaveBeenCalled();
    });

    it("discards the session when another tab clears localStorage", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: {
            phase: "active",
            session: makeActiveSession({ questionsCompleted: 5 }),
          },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(clearFromOtherTab());
      });

      expect(defaultDiscardSession).toHaveBeenCalledOnce();
    });

    it("tells the user another tab's reset dropped the running session", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: {
            phase: "active",
            session: makeActiveSession({ questionsCompleted: 5 }),
          },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(clearFromOtherTab());
      });

      expect(notifications.show).toHaveBeenCalledOnce();
      expect(notifications.show).toHaveBeenCalledWith({
        color: "yellow",
        message:
          "You reset everything in another tab, so this session wasn't saved.",
        title: "Data reset in another tab",
      });
    });

    it("shows no toast for this tab's own reset", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: {
            phase: "active",
            session: makeActiveSession({ questionsCompleted: 5 }),
          },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        announceAppReset();
      });

      expect(notifications.show).not.toHaveBeenCalled();
    });

    it("shows no toast for another tab's reset when no session was running", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "idle" },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(clearFromOtherTab());
      });

      expect(notifications.show).not.toHaveBeenCalled();
      expect(defaultDiscardSession).toHaveBeenCalledOnce();
    });

    it("shows no toast for another tab's reset when the session was below the save threshold", () => {
      renderHook(() =>
        useTestHarness({
          initialPhase: {
            phase: "active",
            session: makeActiveSession({
              config: { type: "open" },
              questionsCompleted: 1,
            }),
          },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      act(() => {
        window.dispatchEvent(clearFromOtherTab());
      });

      expect(notifications.show).not.toHaveBeenCalled();
    });

    it("stops listening for resets on unmount", () => {
      const { unmount } = renderHook(() =>
        useTestHarness({
          initialPhase: { phase: "idle" },
          stackKey: "mnemonica",
          tryFinalizeSession: mockTryFinalizeSession,
        })
      );

      unmount();
      announceAppReset();

      expect(defaultDiscardSession).not.toHaveBeenCalled();
    });
  });
});
