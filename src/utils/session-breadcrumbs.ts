import { LAST_SAVE_FAILED_LSK, LAST_SAVE_FAILED_SHOWN_SSK } from "../constants";
import { analytics } from "../services/analytics";
import { includes } from "./includes";
import { probeStoredValue } from "./localstorage";

const SAVE_FAILURE_REASONS = [
  "write-failed",
  "serialize-failed",
  "corrupt",
  "corrupt-prior-state",
] as const;

export type SaveFailureReason = (typeof SAVE_FAILURE_REASONS)[number];

// Written when a save on page exit or hide fails, as no toast can be relied on
// then. `sessionId` is absent on breadcrumbs stored by older builds.
interface LastSaveFailedBreadcrumb {
  failedAt: string;
  reason: SaveFailureReason;
  sessionId?: string;
}

const isReason = (value: unknown): value is SaveFailureReason =>
  includes(SAVE_FAILURE_REASONS, value);

const isLastSaveFailedBreadcrumb = (
  value: unknown
): value is LastSaveFailedBreadcrumb =>
  typeof value === "object" &&
  value !== null &&
  "reason" in value &&
  "failedAt" in value &&
  isReason(value.reason) &&
  typeof value.failedAt === "string" &&
  (!("sessionId" in value) || typeof value.sessionId === "string");

export const writeLastSaveFailedBreadcrumb = (
  reason: LastSaveFailedBreadcrumb["reason"],
  sessionId: string
): void => {
  try {
    const breadcrumb: LastSaveFailedBreadcrumb = {
      failedAt: new Date().toISOString(),
      reason,
      sessionId,
    };
    localStorage.setItem(LAST_SAVE_FAILED_LSK, JSON.stringify(breadcrumb));
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[breadcrumbs] Failed to write last-save-failed:", error);
    }
    try {
      analytics.trackError(
        error instanceof Error ? error : new Error("Breadcrumb write failed"),
        "writeLastSaveFailedBreadcrumb"
      );
    } catch {
      // intentionally empty
    }
  }
};

export const readLastSaveFailedBreadcrumb =
  (): LastSaveFailedBreadcrumb | null => {
    const probe = probeStoredValue(
      LAST_SAVE_FAILED_LSK,
      isLastSaveFailedBreadcrumb
    );
    switch (probe.status) {
      case "valid":
        return probe.value;
      case "corrupt":
      case "read-error":
        try {
          analytics.trackError(
            new Error(`breadcrumb-read-failed: ${probe.status}`),
            "readLastSaveFailedBreadcrumb"
          );
        } catch {
          // Analytics MUST NOT break the read path.
        }
        // Purged so the trackError above fires once, not on every mount.
        clearLastSaveFailedBreadcrumb();
        return null;
      default:
        return null;
    }
  };

export const clearLastSaveFailedBreadcrumb = (): void => {
  try {
    localStorage.removeItem(LAST_SAVE_FAILED_LSK);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn("[breadcrumbs] Failed to clear last-save-failed:", error);
    }
    try {
      analytics.trackError(
        error instanceof Error
          ? error
          : new Error(`breadcrumb-clear-failed: ${String(error)}`),
        "clearLastSaveFailedBreadcrumb"
      );
    } catch {
      // Analytics MUST NOT break the clear path.
    }
    // removeItem can fail alone (a transient ITP block): a null sentinel still
    // stops the notification from pinning.
    try {
      localStorage.setItem(LAST_SAVE_FAILED_LSK, JSON.stringify(null));
    } catch (sentinelError) {
      if (import.meta.env.DEV) {
        console.warn(
          "clearLastSaveFailedBreadcrumb: sentinel write failed",
          sentinelError
        );
      }
      try {
        analytics.trackError(
          sentinelError instanceof Error
            ? sentinelError
            : new Error(
                `breadcrumb-clear-sentinel-failed: ${String(sentinelError)}`
              ),
          "clearLastSaveFailedBreadcrumb:sentinel"
        );
      } catch {
        // intentionally empty
      }
    }
  }
};

// Only an exact id match clears: one without an id is from an earlier mount and
// still describes a lost session. Probes directly because
// `readLastSaveFailedBreadcrumb` purges an unreadable blob, the mount check's job.
export const clearLastSaveFailedBreadcrumbForSession = (
  sessionId: string
): void => {
  const probe = probeStoredValue(
    LAST_SAVE_FAILED_LSK,
    isLastSaveFailedBreadcrumb
  );
  if (probe.status === "valid" && probe.value.sessionId === sessionId) {
    clearLastSaveFailedBreadcrumb();
  }
};

// Backstop for a breadcrumb that cannot be cleared (#629): sessionStorage has its
// own quota. A read failure returns false, as a repeat toast beats a lost one.
export const hasLastSaveFailedNotificationBeenShown = (
  failedAt: string
): boolean => {
  try {
    return sessionStorage.getItem(LAST_SAVE_FAILED_SHOWN_SSK) === failedAt;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(
        "[breadcrumbs] Failed to read last-save-failed-shown sentinel:",
        error
      );
    }
    try {
      analytics.trackError(
        error instanceof Error
          ? error
          : new Error(`sentinel-read-failed: ${String(error)}`),
        "hasLastSaveFailedNotificationBeenShown"
      );
    } catch {
      // intentionally empty
    }
    return false;
  }
};

export const markLastSaveFailedNotificationShown = (failedAt: string): void => {
  try {
    sessionStorage.setItem(LAST_SAVE_FAILED_SHOWN_SSK, failedAt);
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn(
        "[breadcrumbs] Failed to write last-save-failed-shown sentinel:",
        error
      );
    }
    try {
      analytics.trackError(
        error instanceof Error
          ? error
          : new Error(`sentinel-write-failed: ${String(error)}`),
        "markLastSaveFailedNotificationShown"
      );
    } catch {
      // intentionally empty
    }
  }
};
