import type { ComponentType, LazyExoticComponent } from "react";
import { lazy } from "react";
import { CHUNK_RELOAD_SSK } from "../constants";
import { analytics } from "../services/analytics";
import { isStaleChunkError } from "./stale-chunk";

const CHUNK_RELOADED_PARAM = "chunk-reloaded";

// Left in place, the guard would turn the next stale-chunk error on this path (a
// later deploy in a long-lived tab or PWA window) into the error page.
function clearReloadGuard<M>(module: M): M {
  try {
    sessionStorage.removeItem(`${CHUNK_RELOAD_SSK}${window.location.pathname}`);
  } catch {
    // sessionStorage unavailable: the URL-param guard below applies instead
  }

  const params = new URLSearchParams(window.location.search);
  if (params.has(CHUNK_RELOADED_PARAM)) {
    params.delete(CHUNK_RELOADED_PARAM);
    const query = params.toString();
    const search = query ? `?${query}` : "";
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${search}${window.location.hash}`
    );
  }

  return module;
}

export function lazyWithReload<T extends ComponentType<unknown>>(
  factory: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(() =>
    factory().then(clearReloadGuard, (error: unknown) => {
      if (!isStaleChunkError(error)) {
        throw error;
      }

      const key = `${CHUNK_RELOAD_SSK}${window.location.pathname}`;
      const params = new URLSearchParams(window.location.search);

      let hasReloadSentinel = false;
      try {
        hasReloadSentinel = sessionStorage.getItem(key) !== null;
      } catch {
        // SecurityError when storage is disabled: setItem below fails too and
        // takes the URL-param guard.
      }

      if (hasReloadSentinel || params.has(CHUNK_RELOADED_PARAM)) {
        throw error;
      }

      try {
        sessionStorage.setItem(key, "1");
      } catch {
        // The URL-param guard still prevents an infinite reload loop.
        try {
          const wrapped = new Error("sessionStorage unavailable");
          wrapped.name = "StaleChunkReloadGuardFallback";
          analytics.trackError(wrapped);
        } catch {
          // never let telemetry break the recovery
        }
        params.set(CHUNK_RELOADED_PARAM, "1");
        window.location.search = params.toString();

        return new Promise<never>(() => {
          // Keep Suspense spinner visible while the browser navigates
        });
      }
      window.location.reload();

      return new Promise<never>(() => {
        // Keep Suspense spinner visible while the page reloads
      });
    })
  );
}
