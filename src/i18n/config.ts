import type { InitOptions } from "i18next";
import en from "./locales/en.json";

export const i18nConfig = {
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
  lng: "en",
  react: {
    useSuspense: false,
  },
  resources: {
    en: { translation: en },
  },
} as const satisfies InitOptions;
