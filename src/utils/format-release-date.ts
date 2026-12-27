import type { SupportedLanguage } from "../i18n/supported-languages";

// No `timeZone` on purpose: the release time renders in the viewer's local timezone.
export const formatReleaseDate = (
  iso: string,
  lang: SupportedLanguage
): string =>
  new Date(iso).toLocaleString(lang, {
    dateStyle: "medium",
    timeStyle: "short",
  });
