import { notifications } from "@mantine/notifications";
import type { TFunction } from "i18next";
import { reportSessionPersistenceFailed } from "./localstorage-telemetry";
import { clearLastSaveFailedBreadcrumbForSession } from "./session-breadcrumbs";
import type { FinalizeFailureReason } from "./session-persistence";

/** For a session dropped after its save failed, so no Stop can retry it. */
export const reportDroppedSessionSaveFailure = (
  reason: FinalizeFailureReason,
  sessionId: string,
  context: string,
  t: TFunction
): void => {
  reportSessionPersistenceFailed(reason, context);
  // This toast reports the loss, so the next mount must not report it again.
  clearLastSaveFailedBreadcrumbForSession(sessionId);
  const isUnrecoverable =
    reason === "corrupt" || reason === "corrupt-prior-state";
  const copy = isUnrecoverable ? "sessionStorageCorrupt" : "lastSaveFailed";
  notifications.show({
    color: isUnrecoverable ? "red" : "yellow",
    message: t(`errors.${copy}.message`),
    title: t(`errors.${copy}.title`),
  });
};
