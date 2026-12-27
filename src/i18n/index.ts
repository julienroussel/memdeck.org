import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { i18nConfig } from "./config";
import { changeLanguage, detectLanguage } from "./language";
import "./types";

const detectedLng = detectLanguage();

// lng stays "en" until changeLanguage() has loaded the detected bundle, so a
// failed load leaves i18n.language and the lang attribute matching what renders.
i18n.use(initReactI18next).init({ ...i18nConfig, initAsync: false });

document.documentElement.lang = "en";

export const languageReady: Promise<void> = (async () => {
  if (detectedLng !== "en") {
    await changeLanguage(detectedLng);
  }
})();

// Suppress unhandled rejection — LanguageLoadNotifier handles the user notification.
languageReady.catch(() => {
  // intentional no-op
});
