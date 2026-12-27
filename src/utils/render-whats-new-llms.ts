import type { WhatsNewEntry } from "../data/whats-new";

/**
 * For llms-full.txt: UTC `YYYY-MM-DD` dates and the `en` copy, so crawlers get a
 * locale- and timezone-free view. Sorts itself rather than trust the data order.
 */
export const renderWhatsNewForLlms = (
  entries: readonly WhatsNewEntry[],
  limit: number
): string =>
  [...entries]
    .sort((a, b) => Date.parse(b.releasedAt) - Date.parse(a.releasedAt))
    .slice(0, Math.max(0, limit))
    .map((entry) => {
      const date = new Date(entry.releasedAt).toISOString().slice(0, 10);
      const line = `- ${date} (${entry.type}): ${entry.title.en}`;
      const body = entry.body?.en;
      return body ? `${line} ${body}` : line;
    })
    .join("\n");
