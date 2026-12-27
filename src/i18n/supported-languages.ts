// Imports nothing, so Node scripts such as `whats-new:draft` can load it
// without i18next or other browser-coupled code.
export const SUPPORTED_LANGUAGES = [
  "en",
  "fr",
  "es",
  "de",
  "it",
  "nl",
  "pt",
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];
