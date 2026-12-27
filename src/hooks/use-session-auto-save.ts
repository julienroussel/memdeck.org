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

type UseSessionAutoSaveOptions = {
  stackKey: StackKey;
  statusRef: RefObject<SessionPhase>;
  setStatus: Dispatch<SetStateAction<SessionPhase>>;
  tryFinalizeSession: (session: ActiveSession) => TryFinalizeSessionResult;
  requestFinalization: (
    session: ActiveSession,
    onFailure: OnSaveFailure
  ) => void;
  trySaveCheckpoint: (session: ActiveSession) => TrySaveCheckpointResult;
  discardSession: () => void;
};

// A save on page exit or hide cannot rely on a notification being seen (the
// page is closing or in the background), so a failure writes the breadcrumb
// for the NEXT session start to surface.
const reportPageExitSaveFailure = (
  reason: FinalizeFailureReason,
  context: string,
  sessionId: string
) => {
  writeLastSaveFailedBreadcrumb(reason, sessionId);
  // The context distinguishes this from the :cleanup and useSession:flush
  // call sites in GA, see reportSessionPersistenceFailed.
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

  // Auto-save on stack change. We have time for a re-render, so route through
  // requestFinalization: the flush effect surfaces save failures as a
  // notification. A failed save ends the session, which belongs to the
  // previous stack.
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

  // Auto-save on unmount and page exit. Neither path can wait for a
  // re-render, so we attempt a synchronous save.
  //
  // Internal-navigation unmount (cleanup): React unmounts but the app is
  // still alive. We can show the Mantine notification synchronously here.
  // We do NOT write the breadcrumb in this path, and clear one a failed hide
  // save left: the next mount of useSession would otherwise read it and show
  // a SECOND notification for the same failure.
  //
  // Page hidden (`visibilitychange` to hidden, `pagehide`): mobile browsers and
  // installed PWAs often kill a backgrounded page without warning, so hiding
  // is the last reliable moment to save. The page may also come back, so a
  // mere hide saves a checkpoint (trySaveCheckpoint) of the open or
  // structured session under its own id and leaves it running in memory. A
  // later checkpoint or the final save replaces that history record and adds
  // only the difference to all-time stats, so the session stays one record. A
  // `pagehide` not entering bfcache means the page is really leaving, so it
  // finalizes. No `beforeunload` save: it also fires before a page enters
  // bfcache, and a session finalized there would come back running with every
  // later save, Stop included, a no-op. When several of these events fire for
  // one exit, the session id dedupes them.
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
