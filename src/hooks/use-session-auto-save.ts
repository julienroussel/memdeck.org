import { notifications } from "@mantine/notifications";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { ActiveSession, SessionPhase } from "../types/session";
import type { StackKey } from "../types/stacks";
import type { AppResetOrigin } from "../utils/app-reset";
import { subscribeToAppReset } from "../utils/app-reset";
import { reportSessionPersistenceFailed } from "../utils/localstorage-telemetry";
import { writeLastSaveFailedBreadcrumb } from "../utils/session-breadcrumbs";
import type { FinalizeFailureReason } from "../utils/session-persistence";
import { meetsMinimumSaveThreshold } from "../utils/session-phase";
import { reportDroppedSessionSaveFailure } from "../utils/session-save-failure";
import type {
  OnSaveFailure,
  TryFinalizeSessionResult,
  TrySaveCheckpointResult,
} from "./use-session";

interface UseSessionAutoSaveOptions {
  discardSession: () => void;
  requestFinalization: (
    session: ActiveSession,
    onFailure: OnSaveFailure
  ) => void;
  setStatus: Dispatch<SetStateAction<SessionPhase>>;
  stackKey: StackKey;
  statusRef: RefObject<SessionPhase>;
  tryFinalizeSession: (session: ActiveSession) => TryFinalizeSessionResult;
  trySaveCheckpoint: (session: ActiveSession) => TrySaveCheckpointResult;
}

// Nobody sees a notification on a closing or hidden page, so a failure leaves
// the breadcrumb for the next session start to surface.
const reportPageExitSaveFailure = (
  reason: FinalizeFailureReason,
  context: string,
  sessionId: string
) => {
  writeLastSaveFailedBreadcrumb(reason, sessionId);
  reportSessionPersistenceFailed(reason, context);
  if (import.meta.env.DEV) {
    console.warn(
      `useSessionAutoSave: failed to save session on page exit or hide (${reason})`
    );
  }
};

export const useSessionAutoSave = ({
  stackKey,
  statusRef,
  setStatus,
  tryFinalizeSession,
  requestFinalization,
  trySaveCheckpoint,
  discardSession,
}: UseSessionAutoSaveOptions): void => {
  const { t } = useTranslation();

  // `t` stays out of the deps: a language switch would run the cleanup and
  // finalize the session. Layout-synced so a discarded render leaves no `t`.
  const tRef = useRef(t);
  useLayoutEffect(() => {
    tRef.current = t;
  }, [t]);

  // A stack change can wait for a re-render, so the flush effect notifies a
  // failure. A failed save still ends the session: it belongs to the old stack.
  const prevStackKeyRef = useRef(stackKey);
  useEffect(() => {
    if (prevStackKeyRef.current !== stackKey) {
      prevStackKeyRef.current = stackKey;
      const { current } = statusRef;
      if (current.phase !== "active") {
        return;
      }
      if (meetsMinimumSaveThreshold(current.session)) {
        requestFinalization(current.session, "end");
      } else {
        setStatus({ phase: "idle" });
      }
    }
  }, [stackKey, requestFinalization, statusRef, setStatus]);

  useEffect(() => {
    const handleAppReset = (origin: AppResetOrigin) => {
      const { current } = statusRef;
      // Below the save threshold the session would not have been saved anyway.
      if (
        origin === "other-tab" &&
        current.phase === "active" &&
        meetsMinimumSaveThreshold(current.session)
      ) {
        notifications.show({
          color: "yellow",
          message: tRef.current("errors.resetInOtherTab.message"),
          title: tRef.current("errors.resetInOtherTab.title"),
        });
      }
      discardSession();
    };
    return subscribeToAppReset(handleAppReset);
  }, [discardSession, statusRef]);

  // Unmount and page exit cannot wait for a re-render, so both save
  // synchronously.
  //
  // Unmount (internal navigation): notify now, write no breadcrumb and clear
  // one a failed hide save left, or the next mount shows a second notice.
  //
  // Hide: mobile browsers and PWAs often kill a backgrounded page, so a hide
  // saves a checkpoint under the session id and keeps the session running; a
  // later save replaces that record and adds only the difference to all-time
  // stats. A `pagehide` not entering bfcache finalizes. No `beforeunload`: it
  // also fires before bfcache, and a session finalized there would come back
  // running with every later save, Stop included, a no-op. The session id
  // dedupes several events for one exit.
  useEffect(() => {
    const handlePageHidden = (leaving: boolean) => {
      const { current } = statusRef;
      if (
        current.phase !== "active" ||
        !meetsMinimumSaveThreshold(current.session)
      ) {
        return;
      }
      const result = leaving
        ? tryFinalizeSession(current.session)
        : trySaveCheckpoint(current.session);
      if (result.status === "write-failed") {
        reportPageExitSaveFailure(
          result.reason,
          "useSessionAutoSave:pageHidden",
          current.session.id
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        handlePageHidden(false);
      }
    };

    const handlePageHide = (event: PageTransitionEvent) => {
      handlePageHidden(!event.persisted);
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
      const { current } = statusRef;
      if (
        current.phase !== "active" ||
        !meetsMinimumSaveThreshold(current.session)
      ) {
        return;
      }
      const result = tryFinalizeSession(current.session);
      if (result.status === "write-failed") {
        reportDroppedSessionSaveFailure(
          result.reason,
          current.session.id,
          "useSessionAutoSave:cleanup",
          tRef.current
        );
      }
    };
  }, [tryFinalizeSession, trySaveCheckpoint, statusRef]);
};
