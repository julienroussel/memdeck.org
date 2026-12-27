import type { Locator } from "@playwright/test";

const TRAILING_COUNT_PATTERN = /(?<count>\d+)$/u;

// Throws rather than defaulting, so a missing or reworded sentence fails
// loudly instead of reading as 0.
export async function readCount(sentence: Locator): Promise<number> {
  const text = (await sentence.textContent()) ?? "";
  const match = TRAILING_COUNT_PATTERN.exec(text);
  if (match?.groups?.count === undefined) {
    throw new Error(`No trailing count in badge sentence "${text}"`);
  }
  return Number(match.groups.count);
}
