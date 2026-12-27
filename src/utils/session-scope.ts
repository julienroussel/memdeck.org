import type { ActiveSession } from "../types/session";
import type { StackLimits } from "../types/stack-limits";
import {
  DEFAULT_STACK_LIMITS,
  getRangeSize,
  isSameLimits,
} from "../types/stack-limits";
import type { DeckPosition, StackKey } from "../types/stacks";
import { isSamePositions } from "./focus-positions";

/**
 * `stackLimits` is undefined for a mode without a range (ACAAN); a focus list
 * is Flashcard-only and replaces the range while set.
 */
export type SessionScope =
  | { stackLimits: StackLimits | undefined; focusPositions?: undefined }
  | { focusPositions: readonly DeckPosition[]; stackLimits?: undefined };

export const getScopeSize = (scope: SessionScope): number =>
  scope.focusPositions?.length ??
  getRangeSize(scope.stackLimits ?? DEFAULT_STACK_LIMITS);

/**
 * Also true for a session of another stack: one started on the previous stack
 * is saved after a stack switch, when the scope is already the new stack's, so
 * it must keep its own.
 */
export const hasScope = (
  session: ActiveSession,
  stackKey: StackKey,
  scope: SessionScope
): boolean =>
  session.stackKey !== stackKey ||
  (isSameLimits(session.stackLimits, scope.stackLimits) &&
    (session.mode !== "flashcard" ||
      isSamePositions(session.focusPositions, scope.focusPositions)));

export const withScope = (
  session: ActiveSession,
  stackKey: StackKey,
  scope: SessionScope
): ActiveSession => {
  if (session.stackKey !== stackKey) {
    return session;
  }
  return session.mode === "flashcard"
    ? {
        ...session,
        focusPositions: scope.focusPositions,
        stackLimits: scope.stackLimits,
      }
    : { ...session, stackLimits: scope.stackLimits };
};
