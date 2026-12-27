import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

const NEW_CHALLENGE_PATTERN = /new challenge/iu;
const START_A_SESSION_PATTERN = /start a session/iu;
const START_PRESET_PATTERN = /start \d+ question session/iu;
const PROGRESS_ZERO_PATTERN = /^progress: 0\/\d+$/iu;
const PROGRESS_ONE_PATTERN = /^progress: 1\/\d+$/iu;
const NUMBERONLY_DEEP_LINK = /\/flashcard\/\?try=numberonly$/u;
const NEIGHBOR_DEEP_LINK = /\/flashcard\/\?try=neighbor$/u;
const STRIPPED_FLASHCARD_URL = /\/flashcard\/$/u;
const STRIPPED_ACAAN_URL = /\/acaan\/$/u;
const STRIPPED_DISTANCE_URL = /\/distance\/$/u;
const SESSION_HISTORY_KEY = "memdeck-app-session-history";

interface Seed {
  sessions: Record<string, unknown>[];
  totalSessions: number;
}

function session(
  id: string,
  extra: Record<string, unknown>
): Record<string, unknown> {
  return {
    accuracy: 0.8,
    bestStreak: 5,
    config: { totalQuestions: 10, type: "structured" },
    durationSeconds: 300,
    endedAt: "2026-02-10T10:05:00.000Z",
    fails: 2,
    id,
    questionsCompleted: 10,
    stackKey: "mnemonica",
    startedAt: "2026-02-10T10:00:00.000Z",
    successes: 8,
    ...extra,
  };
}

// One session per whole mode: at least DISCOVERY_MIN_SESSIONS (3), under
// SHARE_NUDGE_MIN_SESSIONS (5). The tie resolves most-used to flashcard, so the
// top suggestions are flashcard-numberonly, then flashcard-neighbor.
const ALL_WHOLE_MODES_SEED: Seed = {
  sessions: [
    session("s0", { flashcardMode: "cardonly", mode: "flashcard" }),
    session("s1", { mode: "spotcheck", spotCheckMode: "missing" }),
    session("s2", { mode: "distance" }),
    session("s3", { mode: "acaan" }),
  ],
  totalSessions: 4,
};

// The init script re-runs on every navigation but leaves FEATURE_DISCOVERY_LSK
// untouched, so accept/dismiss writes survive a reload.
async function seedDiscoveryState(page: Page, seed: Seed) {
  await page.addInitScript((data: Seed) => {
    localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
    localStorage.setItem(
      "memdeck-app-session-history",
      JSON.stringify(data.sessions)
    );
    localStorage.setItem(
      "memdeck-app-all-time-stats",
      JSON.stringify({
        "flashcard:mnemonica": {
          globalBestStreak: 5,
          totalFails: data.totalSessions * 2,
          totalQuestions: data.totalSessions * 10,
          totalSessions: data.totalSessions,
          totalSuccesses: data.totalSessions * 8,
        },
      })
    );
  }, seed);
}

async function seedAndOpenHome(page: Page, seed: Seed) {
  await seedDiscoveryState(page, seed);
  await page.goto("/");
}

// Reveal always advances the question; a wrong choice does not. An open session
// persists past 3 questions, and callers pass 4 because a Reveal before
// autoStart's effect fires is not recorded. Leaving unmounts the page, which
// saves the open session (it has no Stop button).
async function completeQuestionsThenLeave(
  page: Page,
  count: number,
  headingName: string
) {
  const reveal = page.getByRole("button", { name: "Reveal answer" });
  for (let i = 0; i < count; i += 1) {
    await expect(reveal).toBeVisible();
    await reveal.click();
  }
  await page.getByRole("banner").getByRole("link", { name: "MemDeck" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: headingName })
  ).toHaveCount(0);
}

// The save on unmount is synchronous; the poll tolerates an async finalize.
async function latestSessionRecord(page: Page) {
  await expect
    .poll(() =>
      page.evaluate<number, string>((key) => {
        const raw = localStorage.getItem(key);
        const parsed: unknown = raw === null ? null : JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.length : 0;
      }, SESSION_HISTORY_KEY)
    )
    .toBeGreaterThan(0);
  return page.evaluate<Record<string, unknown> | null, string>((key) => {
    const raw = localStorage.getItem(key);
    if (raw === null) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    const first: unknown = Array.isArray(parsed) ? parsed[0] : null;
    const isRecord = (value: unknown): value is Record<string, unknown> =>
      typeof value === "object" && value !== null;
    return isRecord(first) ? first : null;
  }, SESSION_HISTORY_KEY);
}

test.describe("Feature Discovery — Next Challenge card", () => {
  test("shows a suggestion after enough sessions and hides it on dismiss", async ({
    page,
  }) => {
    // At least DISCOVERY_MIN_SESSIONS (3), under SHARE_NUDGE_MIN_SESSIONS (5),
    // so the share nudge stays dormant.
    await seedAndOpenHome(page, {
      sessions: [0, 1, 2, 3].map((index) =>
        session(`seed-${index}`, {
          flashcardMode: "cardonly",
          mode: "flashcard",
        })
      ),
      totalSessions: 4,
    });

    const eyebrow = page.getByText(NEW_CHALLENGE_PATTERN);
    await expect(eyebrow).toBeVisible();
    await expect(page.getByRole("link", { name: "Try it" })).toBeVisible();

    await page.getByRole("button", { name: "Dismiss" }).click();

    await expect(eyebrow).toHaveCount(0);

    // The reload proves the dismissal reached localStorage, not only the
    // in-memory store.
    await page.reload();
    await expect(eyebrow).toHaveCount(0);
  });

  test("Try it lands in the suggested variant and strips the deep-link param", async ({
    page,
  }) => {
    await seedAndOpenHome(page, ALL_WHOLE_MODES_SEED);

    await expect(page.getByText(NEW_CHALLENGE_PATTERN)).toBeVisible();
    const tryLink = page.getByRole("link", { name: "Try it" });
    await expect(tryLink).toHaveAttribute("href", NUMBERONLY_DEEP_LINK);
    await tryLink.click();

    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);
    const persistedMode = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-flashcard-option")
    );
    expect(persistedMode).toBe(JSON.stringify("numberonly"));
  });

  test("accepting a suggestion retires it across a reload", async ({
    page,
  }) => {
    await seedAndOpenHome(page, ALL_WHOLE_MODES_SEED);

    const tryLink = page.getByRole("link", { name: "Try it" });
    await expect(tryLink).toHaveAttribute("href", NUMBERONLY_DEEP_LINK);
    await tryLink.click();
    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);

    // A full navigation re-hydrates from localStorage, so seeing the next
    // suggestion proves the retirement persisted.
    await page.goto("/");

    await expect(page.getByText(NEW_CHALLENGE_PATTERN)).toBeVisible();
    await expect(page.getByRole("link", { name: "Try it" })).toHaveAttribute(
      "href",
      NEIGHBOR_DEEP_LINK
    );
  });

  test("a ?timed=1 deep link enables the timer and strips the param", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
    });
    await page.goto("/acaan/?timed=1");

    await expect(page).toHaveURL(STRIPPED_ACAAN_URL);
    const persistedTimer = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-acaan-trainer-timer")
    );
    expect(persistedTimer).toContain('"enabled":true');
  });

  test("a ?try= deep-linked session records the preselected mode, not the prior default (#704)", async ({
    page,
  }) => {
    // Never seed the deep-linked value itself, or the test passes without
    // testing anything.
    await page.addInitScript(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
      localStorage.setItem(
        "memdeck-app-flashcard-option",
        JSON.stringify("cardonly")
      );
    });
    await page.goto("/flashcard/?try=numberonly");
    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);

    await completeQuestionsThenLeave(page, 4, "Flashcard");

    const record = await latestSessionRecord(page);
    expect(record).not.toBeNull();
    expect(record?.mode).toBe("flashcard");
    expect(record?.flashcardMode).toBe("numberonly");
  });

  test("a ?timed=1 deep-linked session records timed: true, not the default false (#704)", async ({
    page,
  }) => {
    // The timer defaults to disabled, so timed: true can only come from the
    // deep link.
    await page.addInitScript(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
    });
    await page.goto("/flashcard/?timed=1");
    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);

    await completeQuestionsThenLeave(page, 4, "Flashcard");

    const record = await latestSessionRecord(page);
    expect(record).not.toBeNull();
    expect(record?.timed).toBe(true);
  });

  test("a ?try= deep-linked distance session records the preselected mode and preserves the other axis (#704)", async ({
    page,
  }) => {
    // A ?try= sets one axis only. The mode prior differs from the deep link and
    // the convention prior from the default, so a reset of either fails the test.
    await page.addInitScript(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
      localStorage.setItem(
        "memdeck-app-distance-option",
        JSON.stringify("both")
      );
      localStorage.setItem(
        "memdeck-app-distance-convention",
        JSON.stringify("signed")
      );
    });
    await page.goto("/distance/?try=apply");
    await expect(page).toHaveURL(STRIPPED_DISTANCE_URL);

    await completeQuestionsThenLeave(page, 4, "Distance");

    const record = await latestSessionRecord(page);
    expect(record).not.toBeNull();
    expect(record?.mode).toBe("distance");
    expect(record?.distanceMode).toBe("apply");
    expect(record?.distanceConvention).toBe("signed");
  });

  test("an invalid ?try= value is ignored but auto-start still records the page default (#704)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("mnemonica"));
      localStorage.setItem(
        "memdeck-app-flashcard-option",
        JSON.stringify("cardonly")
      );
    });
    await page.goto("/flashcard/?try=garbage");
    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);

    await completeQuestionsThenLeave(page, 4, "Flashcard");

    const record = await latestSessionRecord(page);
    expect(record).not.toBeNull();
    expect(record?.flashcardMode).toBe("cardonly");
  });
});

test.describe("Feature Discovery — post-session summary surface (#698)", () => {
  const SUMMARY_EYEBROW = "Ready for your next challenge?";
  // 3, not 4: the summary may read the post-completion total, and 5 would trip
  // the share nudge and suppress the suggestion.
  const SUMMARY_SEED: Seed = {
    sessions: [0, 1, 2].map((index) =>
      session(`seed-${index}`, { flashcardMode: "cardonly", mode: "flashcard" })
    ),
    totalSessions: 3,
  };

  test("summary 'Try it' preselects the variant AND auto-starts a new session on the same page", async ({
    page,
  }) => {
    await seedDiscoveryState(page, SUMMARY_SEED);
    await page.goto("/flashcard/");

    // A structured session is the only UI path to the summary modal.
    await page.getByRole("button", { name: START_A_SESSION_PATTERN }).click();
    await page
      .getByRole("button", { name: START_PRESET_PATTERN })
      .first()
      .click();
    await expect(page.getByText(PROGRESS_ZERO_PATTERN)).toBeVisible();
    await page.getByRole("button", { name: "Reveal answer" }).click();
    // stopSession reads the committed status synchronously: Stop before "1/N"
    // lands would discard the session instead of summarising it.
    await expect(page.getByText(PROGRESS_ONE_PATTERN)).toBeVisible();
    await page.getByRole("button", { name: "Stop" }).click();

    await expect(page.getByText("Session Complete")).toBeVisible();

    // A same-mode sub-variant outranks the timed nudge, so the CTA always
    // carries a ?try= variant.
    await expect(page.getByText(SUMMARY_EYEBROW)).toBeVisible();
    const tryLink = page.getByRole("link", { name: "Try it" });
    const href = await tryLink.getAttribute("href");
    expect(href).toBeTruthy();
    const variant = new URL(href ?? "", "http://localhost").searchParams.get(
      "try"
    );
    expect(variant).toBeTruthy();

    await tryLink.click();

    await expect(page).toHaveURL(STRIPPED_FLASHCARD_URL);

    await completeQuestionsThenLeave(page, 4, "Flashcard");

    // "open" proves a fresh auto-start, not the structured session above.
    await expect
      .poll(() =>
        page.evaluate<string | null, string>((key) => {
          const raw = localStorage.getItem(key);
          if (raw === null) {
            return null;
          }
          const parsed: unknown = JSON.parse(raw);
          const isRecord = (value: unknown): value is Record<string, unknown> =>
            typeof value === "object" && value !== null;
          const latest: unknown = Array.isArray(parsed) ? parsed[0] : null;
          if (!isRecord(latest)) {
            return null;
          }
          const config = isRecord(latest.config) ? latest.config : {};
          return `${String(config.type)}:${String(latest.flashcardMode ?? "")}`;
        }, SESSION_HISTORY_KEY)
      )
      .toBe(`open:${variant}`);
  });
});
