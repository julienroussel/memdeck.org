import { SHARE_NUDGE_MIN_SESSIONS } from "../constants";

// Also gates the discovery card, so only one home card shows at a time.
export const isShareNudgePending = (
  shareDismissed: boolean,
  totalSessions: number
): boolean => !shareDismissed && totalSessions >= SHARE_NUDGE_MIN_SESSIONS;
