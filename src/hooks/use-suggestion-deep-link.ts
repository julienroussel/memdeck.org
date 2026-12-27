import { useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

/** Returns `true` once its guard has accepted and applied the raw value. */
type TryHandler = (rawValue: string) => boolean;

// `?try=` comes from a URL anyone can share: build every handler with this, so
// a value reaches the setter only once the page's guard accepts it.
export const tryHandler =
  <T extends string>(
    guard: (value: unknown) => value is T,
    apply: (value: T) => void
  ): TryHandler =>
  (rawValue) => {
    if (guard(rawValue)) {
      apply(rawValue);
      return true;
    }
    return false;
  };

interface UseSuggestionDeepLinkOptions {
  onTimed?: () => void;
  /** One per preselectable axis; the first match wins, so value sets must be disjoint. */
  tryHandlers?: readonly TryHandler[];
}

const TRY_PARAM = "try";
const TIMED_PARAM = "timed";
const TIMED_ENABLED_VALUE = "1";

/**
 * Applies `?try=` / `?timed=` once per appearance of the params (the latch
 * resets when they clear), then strips them with a replace navigation.
 * `useLayoutEffect` so no frame of the page's default mode paints; the
 * prerender runs the real app in Playwright, so there is no SSR warning.
 *
 * @returns `true` while the params are on the URL: callers gate their
 * single-shot auto-start on it so it captures the deep-linked config (#704).
 */
export const useSuggestionDeepLink = ({
  tryHandlers,
  onTimed,
}: UseSuggestionDeepLinkOptions): boolean => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // Synced in a layout effect declared before the applying one, not during
  // render, so a discarded render cannot leave its handlers behind.
  const tryHandlersRef = useRef(tryHandlers);
  const onTimedRef = useRef(onTimed);
  useLayoutEffect(() => {
    tryHandlersRef.current = tryHandlers;
    onTimedRef.current = onTimed;
  }, [tryHandlers, onTimed]);
  const appliedRef = useRef(false);

  useLayoutEffect(() => {
    const tryValue = searchParams.get(TRY_PARAM);
    const timedValue = searchParams.get(TIMED_PARAM);
    if (tryValue === null && timedValue === null) {
      // So the post-session "Try it" (#698) re-applies on a page that itself
      // arrived via a deep-link.
      appliedRef.current = false;
      return;
    }
    if (appliedRef.current) {
      return;
    }
    appliedRef.current = true;

    if (tryValue !== null) {
      for (const handler of tryHandlersRef.current ?? []) {
        if (handler(tryValue)) {
          break;
        }
      }
    }
    if (timedValue === TIMED_ENABLED_VALUE) {
      onTimedRef.current?.();
    }

    // These routes carry no other query params, so the bare pathname is safe.
    navigate(pathname, { replace: true });
  }, [searchParams, navigate, pathname]);

  return (
    searchParams.get(TRY_PARAM) !== null ||
    searchParams.get(TIMED_PARAM) !== null
  );
};
