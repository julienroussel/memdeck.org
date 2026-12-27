import { notifications } from "@mantine/notifications";
import i18next from "i18next";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { analytics } from "../services/analytics";
import { clearLastSaveFailedBreadcrumbForSession } from "./session-breadcrumbs";
import {
  isUnrecoverableSaveFailure,
  reportDroppedSessionSaveFailure,
} from "./session-save-failure";

vi.mock("@mantine/notifications", () => ({
  notifications: { show: vi.fn() },
}));

vi.mock("../services/analytics", () => ({
  analytics: { trackError: vi.fn() },
}));

vi.mock("./session-breadcrumbs", () => ({
  clearLastSaveFailedBreadcrumbForSession: vi.fn(),
}));

describe("isUnrecoverableSaveFailure", () => {
  it.each([
    ["corrupt", true],
    ["corrupt-prior-state", true],
    ["serialize-failed", false],
    ["write-failed", false],
  ] as const)("classes %s as unrecoverable: %s", (reason, expected) => {
    expect(isUnrecoverableSaveFailure(reason)).toBe(expected);
  });
});

describe("reportDroppedSessionSaveFailure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports the failure under the caller's context", () => {
    reportDroppedSessionSaveFailure(
      "write-failed",
      "session-1",
      "useSession:startSession",
      i18next.t
    );

    expect(analytics.trackError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "reason=write-failed" }),
      "useSession:startSession"
    );
  });

  it("clears the breadcrumb left for that session, as the toast reports the loss", () => {
    reportDroppedSessionSaveFailure(
      "write-failed",
      "session-1",
      "useSession:flush",
      i18next.t
    );

    expect(clearLastSaveFailedBreadcrumbForSession).toHaveBeenCalledWith(
      "session-1"
    );
  });

  it.each(["write-failed", "serialize-failed"] as const)(
    "shows a yellow session-discarded toast for a recoverable %s",
    (reason) => {
      reportDroppedSessionSaveFailure(
        reason,
        "session-1",
        "useSession:flush",
        i18next.t
      );

      expect(notifications.show).toHaveBeenCalledWith({
        color: "yellow",
        message: i18next.t("errors.lastSaveFailed.message"),
        title: i18next.t("errors.lastSaveFailed.title"),
      });
    }
  );

  it.each(["corrupt", "corrupt-prior-state"] as const)(
    "shows the red corrupt-storage toast for an unrecoverable %s",
    (reason) => {
      reportDroppedSessionSaveFailure(
        reason,
        "session-1",
        "useSession:flush",
        i18next.t
      );

      expect(notifications.show).toHaveBeenCalledWith({
        color: "red",
        message: i18next.t("errors.sessionStorageCorrupt.message"),
        title: i18next.t("errors.sessionStorageCorrupt.title"),
      });
    }
  );
});
