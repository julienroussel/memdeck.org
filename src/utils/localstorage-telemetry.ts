import { notifications } from "@mantine/notifications";
import i18next from "i18next";
import { analytics } from "../services/analytics";
import type { FinalizeFailureReason } from "./session-persistence";

export const reportLocalDbCorruption = (key: string, cause: unknown): void => {
  // Construct a fresh Error in every branch so the caller's Error is never
  // mutated and its message — which on V8 can include a snippet of the
  // unparsed input for `JSON.parse` SyntaxErrors — never reaches GA.
  let wrapped: Error;
  if (cause instanceof Error) {
    wrapped = new Error(`type=Error name=${cause.name}`);
  } else if (typeof cause === "string") {
    wrapped = new Error(`type=string length=${cause.length}`);
  } else {
    wrapped = new Error(`type=${typeof cause}`);
  }
  wrapped.name = "LocalDbCorruption";
  analytics.trackError(wrapped, `key=${key}`);
};

// Scrubbed like `reportLocalDbCorruption`: the original message never reaches GA.
export const reportLocalDbWriteFailed = (key: string, cause: unknown): void => {
  let wrapped: Error;
  if (cause instanceof Error) {
    wrapped = new Error(`type=Error name=${cause.name}`);
  } else if (typeof cause === "string") {
    wrapped = new Error(`type=string length=${cause.length}`);
  } else {
    wrapped = new Error(`type=${typeof cause}`);
  }
  wrapped.name = "LocalDbWriteFailed";
  analytics.trackError(wrapped, `key=${key}`);
};

// Shares `reportLocalDbWriteFailed`'s GA names so one query counts every failed
// write; reasons with no failed `setItem` stay out of that bucket. `corrupt` is
// two failed writes (the stats, then the history rollback) sent as one event, so
// the bucket slightly under-counts them.
const PERSISTENCE_FAILURE_NAMES = {
  corrupt: "LocalDbWriteFailed",
  "corrupt-prior-state": "LocalDbPersistenceFailed",
  "serialize-failed": "LocalDbPersistenceFailed",
  "write-failed": "LocalDbWriteFailed",
} as const satisfies Record<FinalizeFailureReason, string>;

export const reportSessionPersistenceFailed = (
  reason: FinalizeFailureReason,
  context: string
): void => {
  const wrapped = new Error(`reason=${reason}`);
  wrapped.name = PERSISTENCE_FAILURE_NAMES[reason];
  analytics.trackError(wrapped, context);
};

// Mantine's `id` only replaces a toast still visible; `useLocalDb`'s
// `reportedWriteKeyRef` reports once per run of failures, reset by a success.
export const notifyLocalDbWriteFailed = (key: string): void => {
  notifications.show({
    color: "yellow",
    id: `local-db-write-failed-${key}`,
    message: i18next.t("errors.localDbWriteFailed.message"),
    title: i18next.t("errors.localDbWriteFailed.title"),
  });
};

// Post-mount corruption only: consumers like `useStackLimits` toast mount-time
// corruption themselves. The dedup is `useLocalDb`'s `wasValidRef`.
export const notifyLocalDbCorruption = (key: string): void => {
  notifications.show({
    color: "yellow",
    id: `local-db-corrupt-${key}`,
    message: i18next.t("errors.localDbCorrupt.message"),
    title: i18next.t("errors.localDbCorrupt.title"),
  });
};

export const handleLocalDbWriteFailed = (key: string, cause: unknown): void => {
  reportLocalDbWriteFailed(key, cause);
  notifyLocalDbWriteFailed(key);
};

// A corruption toast that throws would otherwise fail with no signal.
export const reportLocalDbNotifyFailed = (
  key: string,
  cause: unknown
): void => {
  let wrapped: Error;
  if (cause instanceof Error) {
    wrapped = new Error(`type=Error name=${cause.name}`);
  } else if (typeof cause === "string") {
    wrapped = new Error(`type=string length=${cause.length}`);
  } else {
    wrapped = new Error(`type=${typeof cause}`);
  }
  wrapped.name = "LocalDbNotifyFailed";
  analytics.trackError(wrapped, `key=${key}`);
};
