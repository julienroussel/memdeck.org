import { notifications } from "@mantine/notifications";
import i18next from "i18next";
import { SITE_NAME, SITE_URL } from "../constants";

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

export const canNativeShare = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.share === "function";

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException && error.name === "AbortError";

export const shareMemDeck = async (message: string): Promise<ShareResult> => {
  if (canNativeShare()) {
    try {
      await navigator.share({
        text: message,
        title: SITE_NAME,
        url: SITE_URL,
      });
      return "shared";
    } catch (error) {
      if (isAbortError(error)) {
        return "cancelled";
      }
    }
  }

  // Clipboard fallback for desktop, or after a non-abort native share failure
  try {
    await navigator.clipboard.writeText(message);
    return "copied";
  } catch {
    return "failed";
  }
};

// No toast for "shared" (the native sheet was the feedback) or "cancelled".
export const notifyShareResult = (result: ShareResult): void => {
  if (result === "copied") {
    notifications.show({ color: "green", message: i18next.t("share.copied") });
  } else if (result === "failed") {
    notifications.show({
      color: "red",
      message: i18next.t("errors.somethingWentWrong"),
    });
  }
};
