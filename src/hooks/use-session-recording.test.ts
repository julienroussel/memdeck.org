import { act, renderHook } from "@testing-library/react";
import { createElement, StrictMode, useEffect, useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { makeActiveSession } from "../test-utils/session-factories";
import type { ActiveSession, SessionPhase } from "../types/session";
import { useSessionRecording } from "./use-session-recording";

const useTestHarness = (initialSession: ActiveSession) => {
  const [status, setStatus] = useState<SessionPhase>({
    phase: "active",
    session: initialSession,
  });
  const recording = useSessionRecording({ setStatus });
  return { recording, status };
};

const useDedupedEffect = (onSideEffect: (id: string) => void): void => {
  const requestedRef = useRef(new Set<string>());
  useEffect(() => {
    const id = "session-1";
    if (requestedRef.current.has(id)) {
      return;
    }
    requestedRef.current.add(id);
    onSideEffect(id);
  }, [onSideEffect]);
};

function assertActive(
  status: SessionPhase
): asserts status is { phase: "active"; session: ActiveSession } {
  if (status.phase !== "active") {
    throw new Error("expected active phase");
  }
}

describe("useSessionRecording", () => {
  describe("recordCorrect", () => {
    it("increments successes and currentStreak", () => {
      const { result } = renderHook(() => useTestHarness(makeActiveSession()));

      act(() => {
        result.current.recording.recordCorrect();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.successes).toBe(1);
      expect(status.session.currentStreak).toBe(1);
    });

    it("updates bestStreak when the current streak exceeds the previous best", () => {
      const { result } = renderHook(() =>
        useTestHarness(makeActiveSession({ bestStreak: 4, currentStreak: 4 }))
      );

      act(() => {
        result.current.recording.recordCorrect();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.currentStreak).toBe(5);
      expect(status.session.bestStreak).toBe(5);
    });

    it("does not lower bestStreak when currentStreak is below it", () => {
      const { result } = renderHook(() =>
        useTestHarness(makeActiveSession({ bestStreak: 10, currentStreak: 0 }))
      );

      act(() => {
        result.current.recording.recordCorrect();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.currentStreak).toBe(1);
      expect(status.session.bestStreak).toBe(10);
    });
  });

  describe("recordIncorrect", () => {
    it("increments fails and resets currentStreak to 0", () => {
      const { result } = renderHook(() =>
        useTestHarness(makeActiveSession({ currentStreak: 5 }))
      );

      act(() => {
        result.current.recording.recordIncorrect();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.fails).toBe(1);
      expect(status.session.currentStreak).toBe(0);
    });

    it("preserves bestStreak when resetting currentStreak", () => {
      const { result } = renderHook(() =>
        useTestHarness(makeActiveSession({ bestStreak: 8, currentStreak: 5 }))
      );

      act(() => {
        result.current.recording.recordIncorrect();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.currentStreak).toBe(0);
      expect(status.session.bestStreak).toBe(8);
    });
  });

  describe("recordQuestionAdvanced", () => {
    it("increments questionsCompleted", () => {
      const { result } = renderHook(() => useTestHarness(makeActiveSession()));

      act(() => {
        result.current.recording.recordQuestionAdvanced();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.questionsCompleted).toBe(1);
    });

    it("accumulates a recordCorrect bump and a recordQuestionAdvanced bump from the same event", () => {
      // applyAnswerOutcome calls both in one handler, so each updater must
      // build on the queued `prev`.
      const { result } = renderHook(() => useTestHarness(makeActiveSession()));

      act(() => {
        result.current.recording.recordCorrect();
        result.current.recording.recordQuestionAdvanced();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.successes).toBe(1);
      expect(status.session.currentStreak).toBe(1);
      expect(status.session.bestStreak).toBe(1);
      expect(status.session.questionsCompleted).toBe(1);
    });

    it("setters remain idempotent under StrictMode re-render (committed state matches single-invoke)", () => {
      // Committed state only: StrictMode discards the second updater result,
      // so an updater that mutates a closure variable would still pass.
      const { result } = renderHook(() => useTestHarness(makeActiveSession()), {
        wrapper: ({ children }) => createElement(StrictMode, null, children),
      });

      act(() => {
        result.current.recording.recordCorrect();
      });
      act(() => {
        result.current.recording.recordQuestionAdvanced();
      });

      const { status } = result.current;
      assertActive(status);
      expect(status.session.successes).toBe(1);
      expect(status.session.currentStreak).toBe(1);
      expect(status.session.bestStreak).toBe(1);
      expect(status.session.questionsCompleted).toBe(1);
    });

    it("dedupe-ref pattern: useEffect-driven side effect fires exactly once under StrictMode", () => {
      // The shape of use-session.ts's `requestedFinalizationIdsRef`. A
      // `useState<Set>` substitute would also pass: it survives the remount too.
      const onSideEffect = vi.fn();

      renderHook(() => useDedupedEffect(onSideEffect), {
        wrapper: ({ children }) => createElement(StrictMode, null, children),
      });

      expect(onSideEffect).toHaveBeenCalledExactlyOnceWith("session-1");
    });
  });

  describe("when phase is not active", () => {
    it("recordCorrect is a no-op when phase is idle", () => {
      const { result } = renderHook(() => {
        const [status, setStatus] = useState<SessionPhase>({ phase: "idle" });
        const recording = useSessionRecording({ setStatus });
        return { recording, status };
      });

      act(() => {
        result.current.recording.recordCorrect();
      });

      expect(result.current.status.phase).toBe("idle");
    });

    it("recordIncorrect is a no-op when phase is idle", () => {
      const { result } = renderHook(() => {
        const [status, setStatus] = useState<SessionPhase>({ phase: "idle" });
        const recording = useSessionRecording({ setStatus });
        return { recording, status };
      });

      act(() => {
        result.current.recording.recordIncorrect();
      });

      expect(result.current.status.phase).toBe("idle");
    });

    it("recordQuestionAdvanced is a no-op when phase is idle", () => {
      const { result } = renderHook(() => {
        const [status, setStatus] = useState<SessionPhase>({ phase: "idle" });
        const recording = useSessionRecording({ setStatus });
        return { recording, status };
      });

      act(() => {
        result.current.recording.recordQuestionAdvanced();
      });

      expect(result.current.status.phase).toBe("idle");
    });
  });
});
