import i18n from "i18next";
import { LANGUAGE_LSK, LOCALE_RELOAD_SSK } from "../constants";
import { analytics } from "../services/analytics";
import { includes } from "../utils/includes";
import { isStaleChunkError } from "../utils/stale-chunk";
import type en from "./locales/en.json";
import type { SupportedLanguage } from "./supported-languages";
import { SUPPORTED_LANGUAGES } from "./supported-languages";

export const LANGUAGE_LABELS = {
  de: "Deutsch",
  en: "English",
  es: "Español",
  fr: "Français",
  it: "Italiano",
  nl: "Nederlands",
  pt: "Português",
} as const satisfies Record<SupportedLanguage, string>;

export const LANGUAGE_CODES = {
  de: "DE",
  en: "EN",
  es: "ES",
  fr: "FR",
  it: "IT",
  nl: "NL",
  pt: "PT",
} as const satisfies Record<SupportedLanguage, string>;

export const isSupportedLanguage = (lang: string): lang is SupportedLanguage =>
  includes(SUPPORTED_LANGUAGES, lang);

export const detectLanguage = (): SupportedLanguage => {
  try {
    const stored = localStorage.getItem(LANGUAGE_LSK);
    if (stored && isSupportedLanguage(stored)) {
      return stored;
    }
  } catch {
    // localStorage may be unavailable (private browsing, sandboxed iframe, etc.)
  }

  const [browserLang] = navigator.language.split("-");
  if (browserLang && isSupportedLanguage(browserLang)) {
    return browserLang;
  }

  return "en";
};

// Typed with the English shape so a key missing from any locale fails typecheck.
export const languageLoaders: Record<
  Exclude<SupportedLanguage, "en">,
  () => Promise<{ default: typeof en }>
> = {
  de: () => import("./locales/de.json"),
  es: () => import("./locales/es.json"),
  fr: () => import("./locales/fr.json"),
  it: () => import("./locales/it.json"),
  nl: () => import("./locales/nl.json"),
  pt: () => import("./locales/pt.json"),
};

/**
 * Force-update the service worker so the next page load serves fresh assets.
 * Waits for the new worker to activate before returning.
 */
async function updateServiceWorker(): Promise<void> {
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) {
    return;
  }

  await registration.update();

  const { waiting } = registration;
  if (!waiting) {
    return;
  }

  // Wait for the new worker to take over before reloading.
  // Race against a timeout so a stuck worker cannot hang the recovery.
  await Promise.race([
    new Promise<void>((resolve) => {
      waiting.addEventListener("statechange", () => {
        if (waiting.state === "activated" || waiting.state === "redundant") {
          resolve();
        }
      });
      // Skip waiting if it supports the message (Workbox convention).
      waiting.postMessage({ type: "SKIP_WAITING" });
    }),
    new Promise<void>((resolve) => {
      setTimeout(resolve, 3000);
    }),
  ]);
}

/**
 * If the locale chunk 404s due to a stale deployment, update the service
 * worker and reload the page once to pick up the new assets. A sessionStorage
 * guard prevents infinite reload loops.
 *
 * @returns `true` if a reload was triggered (caller should bail out).
 */
async function reloadOnStaleChunk(error: unknown): Promise<boolean> {
  if (!isStaleChunkError(error)) {
    return false;
  }
  try {
    if (sessionStorage.getItem(LOCALE_RELOAD_SSK)) {
      return false;
    }
    sessionStorage.setItem(LOCALE_RELOAD_SSK, "1");
    try {
      await updateServiceWorker();
    } catch {
      // SW update failed — proceed with reload anyway
    }
    window.location.reload();
    return true;
  } catch {
    // sessionStorage unavailable — cannot guard against loops, so skip reload
    return false;
  }
}

function clearReloadGuard(): void {
  try {
    sessionStorage.removeItem(LOCALE_RELOAD_SSK);
  } catch {
    // sessionStorage unavailable — report once so we can observe the rate of
    // this fallback in GA. Wrapped in its own try/catch because telemetry
    // MUST NOT break the recovery path.
    try {
      const wrapped = new Error("sessionStorage.removeItem failed");
      wrapped.name = "ReloadGuardClearFailed";
      analytics.trackError(wrapped);
    } catch {
      // never let telemetry break the recovery
    }
  }
}

let changeLanguageCallId = 0;

type LanguageChange = "applied" | "superseded" | "reloading";

export const changeLanguage = async (
  lang: SupportedLanguage
): Promise<LanguageChange> => {
  changeLanguageCallId += 1;
  const callId = changeLanguageCallId;

  if (!i18n.hasResourceBundle(lang, "translation") && lang !== "en") {
    const loader = languageLoaders[lang];
    if (loader) {
      try {
        const module = await loader();
        if (callId !== changeLanguageCallId) {
          return "superseded";
        }
        i18n.addResourceBundle(lang, "translation", module.default);
      } catch (error: unknown) {
        // A newer pick replaced this one: its failure must not reload the
        // page or show an error over the language now displayed.
        if (callId !== changeLanguageCallId) {
          return "superseded";
        }
        if (await reloadOnStaleChunk(error)) {
          return "reloading";
        }
        throw error;
      }
    }
  }

  // Bundle loaded successfully — clear the reload guard so future
  // deployments can retry if another stale chunk appears.
  clearReloadGuard();

  await i18n.changeLanguage(lang);
  if (callId !== changeLanguageCallId) {
    return "superseded";
  }
  try {
    localStorage.setItem(LANGUAGE_LSK, lang);
  } catch {
    // localStorage may be unavailable (private browsing, sandboxed iframe, etc.)
  }
  document.documentElement.lang = lang;
  return "applied";
};
