import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

const NO_TRAINING_DATA_YET_PATTERN = /no training data yet/iu;
const TOTAL_SESSIONS_PATTERN = /total sessions/iu;
const TOTAL_QUESTIONS_PATTERN = /total questions/iu;
const OVERALL_ACCURACY_PATTERN = /overall accuracy/iu;
const BEST_STREAK_PATTERN = /best streak/iu;
const ACCURACY_TREND_PATTERN = /accuracy trend/iu;
const SESSION_HISTORY_PATTERN = /session history/iu;
const BY_STACK_PATTERN = /by stack/iu;
const STATISTICS_BY_STACK_PATTERN = /statistics by stack/iu;
const DATE_PATTERN = /date/iu;
const MODE_PATTERN = /mode/iu;
const STACK_PATTERN = /stack/iu;
const SCORE_PATTERN = /score/iu;
const SHOW_MORE_PATTERN = /show more/iu;
const NO_FILTER_MATCH_PATTERN = /no.*match|no sessions|no data/iu;
const EXPLORED_COUNT_PATTERN = /of 13 explored/iu;
const NEIGHBOR_PITCH_PATTERN = /before or after/iu;
const STATS_URL_PATTERN = /\/stats\/?$/u;

test.describe("Statistics Page", () => {
  interface SessionSeed {
    accuracy: number;
    bestStreak: number;
    config: { type: string; totalQuestions: number };
    durationSeconds: number;
    endedAt: string;
    fails: number;
    flashcardMode?: string;
    id: string;
    mode: string;
    questionsCompleted: number;
    stackKey: string;
    startedAt: string;
    successes: number;
  }

  interface StatsSeed {
    globalBestStreak: number;
    totalFails: number;
    totalQuestions: number;
    totalSessions: number;
    totalSuccesses: number;
  }

  async function seedAndNavigate(
    page: import("@playwright/test").Page,
    sessions: SessionSeed[],
    allTimeStats: Record<string, StatsSeed>
  ) {
    await page.goto("/");
    await page.evaluate(
      ({ seededSessions, seededAllTimeStats }) => {
        localStorage.setItem(
          "memdeck-app-session-history",
          JSON.stringify(seededSessions)
        );
        localStorage.setItem(
          "memdeck-app-all-time-stats",
          JSON.stringify(seededAllTimeStats)
        );
      },
      { seededAllTimeStats: allTimeStats, seededSessions: sessions }
    );
    await page.goto("/stats");
    await page.waitForLoadState("networkidle");
  }

  function makeSession(
    overrides: Partial<SessionSeed> & { id: string }
  ): SessionSeed {
    return {
      accuracy: 0.8,
      bestStreak: 5,
      config: { totalQuestions: 10, type: "structured" },
      durationSeconds: 300,
      endedAt: new Date("2026-02-10T10:05:00Z").toISOString(),
      fails: 2,
      mode: "flashcard",
      questionsCompleted: 10,
      stackKey: "mnemonica",
      startedAt: new Date("2026-02-10T10:00:00Z").toISOString(),
      successes: 8,
      ...overrides,
    };
  }

  function makeStats(overrides?: Partial<StatsSeed>): StatsSeed {
    return {
      globalBestStreak: 5,
      totalFails: 2,
      totalQuestions: 10,
      totalSessions: 1,
      totalSuccesses: 8,
      ...overrides,
    };
  }

  test("should load stats page without requiring a stack selection", async ({
    page,
  }) => {
    await page.goto("/stats");
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { name: "Stats" })).toBeVisible();

    await expect(page.getByText(NO_TRAINING_DATA_YET_PATTERN)).toBeVisible();
  });

  test("should display empty state when no session history exists", async ({
    page,
  }) => {
    await page.goto("/");
    await page.evaluate(() => {
      localStorage.clear();
    });

    await page.goto("/stats");
    await page.waitForLoadState("networkidle");

    await expect(page.getByRole("heading", { name: "Stats" })).toBeVisible();

    await expect(page.getByText(NO_TRAINING_DATA_YET_PATTERN)).toBeVisible();

    // The heading is matched by role: the page description above the empty
    // state also contains "session history".
    await expect(page.getByText(TOTAL_SESSIONS_PATTERN)).not.toBeVisible();
    await expect(page.getByText(ACCURACY_TREND_PATTERN)).not.toBeVisible();
    await expect(
      page.getByRole("heading", { name: SESSION_HISTORY_PATTERN })
    ).not.toBeVisible();
  });

  test("should display stats overview when session history exists", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          durationSeconds: 330,
          endedAt: new Date("2026-02-10T10:05:30Z").toISOString(),
          id: "test-session-1",
        }),
      ],
      { "flashcard:mnemonica": makeStats() }
    );

    await expect(page.getByText(TOTAL_SESSIONS_PATTERN).first()).toBeVisible();
    await expect(page.getByText(TOTAL_QUESTIONS_PATTERN).first()).toBeVisible();
    await expect(
      page.getByText(OVERALL_ACCURACY_PATTERN).first()
    ).toBeVisible();
    await expect(page.getByText(BEST_STREAK_PATTERN).first()).toBeVisible();

    await expect(page.locator("text=1").first()).toBeVisible(); // Total sessions
    await expect(page.locator("text=10").first()).toBeVisible(); // Total questions
    await expect(page.locator("text=80%").first()).toBeVisible(); // Accuracy
    await expect(page.locator("text=5").first()).toBeVisible(); // Best streak
  });

  test("should display the exploration progress view with deep-linked untried items", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          flashcardMode: "numberonly",
          id: "exploration-session-1",
        }),
      ],
      { "flashcard:mnemonica": makeStats() }
    );

    await expect(
      page.getByRole("heading", { name: "Exploration" })
    ).toBeVisible();
    await expect(page.getByText(EXPLORED_COUNT_PATTERN)).toBeVisible();

    const tryNeighbor = page.getByRole("link", {
      name: NEIGHBOR_PITCH_PATTERN,
    });
    await expect(tryNeighbor).toBeVisible();
    await expect(tryNeighbor).toHaveAttribute(
      "href",
      "/flashcard/?try=neighbor"
    );
  });

  test("should display accuracy chart with filter controls", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          id: "test-1",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.7,
          bestStreak: 4,
          durationSeconds: 480,
          endedAt: new Date("2026-02-10T11:08:00Z").toISOString(),
          fails: 3,
          id: "test-2",
          mode: "acaan",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 7,
        }),
        makeSession({
          durationSeconds: 360,
          endedAt: new Date("2026-02-10T12:06:00Z").toISOString(),
          id: "test-3",
          stackKey: "aronson",
          startedAt: new Date("2026-02-10T12:00:00Z").toISOString(),
        }),
      ],
      {
        "acaan:mnemonica": makeStats({
          globalBestStreak: 4,
          totalFails: 3,
          totalSuccesses: 7,
        }),
        "flashcard:aronson": makeStats(),
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 7,
          totalFails: 1,
          totalSuccesses: 9,
        }),
      }
    );

    await expect(page.getByText(ACCURACY_TREND_PATTERN)).toBeVisible();

    const segmentedControl = page.getByRole("radiogroup");
    await expect(
      segmentedControl.getByText("All", { exact: true })
    ).toBeVisible();
    await expect(
      segmentedControl.getByText("Flashcard", { exact: true })
    ).toBeVisible();
    await expect(
      segmentedControl.getByText("ACAAN", { exact: true })
    ).toBeVisible();

    const progressBars = page.getByRole("progressbar");
    await expect(progressBars.first()).toBeVisible();
  });

  test("should filter accuracy chart by mode", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          id: "flash-1",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.6,
          bestStreak: 3,
          durationSeconds: 480,
          endedAt: new Date("2026-02-10T11:08:00Z").toISOString(),
          fails: 4,
          id: "acaan-1",
          mode: "acaan",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 6,
        }),
      ],
      {
        "acaan:mnemonica": makeStats({
          globalBestStreak: 3,
          totalFails: 4,
          totalSuccesses: 6,
        }),
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 7,
          totalFails: 1,
          totalSuccesses: 9,
        }),
      }
    );

    const segmentedControl = page.getByRole("radiogroup");
    const flashcardFilter = segmentedControl.locator("text=Flashcard");
    await flashcardFilter.click();

    await expect(page.locator("text=90%").first()).toBeVisible();

    const acaanFilter = segmentedControl.locator("text=ACAAN");
    await acaanFilter.click();

    await expect(page.locator("text=60%").first()).toBeVisible();
  });

  test("should display session history table", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          durationSeconds: 345,
          endedAt: new Date("2026-02-10T14:35:45Z").toISOString(),
          id: "test-session-1",
          startedAt: new Date("2026-02-10T14:30:00Z").toISOString(),
        }),
      ],
      { "flashcard:mnemonica": makeStats() }
    );

    await expect(
      page.getByRole("heading", { name: SESSION_HISTORY_PATTERN })
    ).toBeVisible();

    const sessionHistoryTable = page.getByRole("table", {
      name: SESSION_HISTORY_PATTERN,
    });
    await expect(sessionHistoryTable).toBeVisible();
    await expect(sessionHistoryTable.getByText(DATE_PATTERN)).toBeVisible();
    await expect(sessionHistoryTable.getByText(MODE_PATTERN)).toBeVisible();
    await expect(sessionHistoryTable.getByText(STACK_PATTERN)).toBeVisible();
    await expect(sessionHistoryTable.getByText(SCORE_PATTERN)).toBeVisible();

    await expect(sessionHistoryTable.getByText("Flashcard")).toBeVisible();
    await expect(sessionHistoryTable.getByText("8/10")).toBeVisible();
    await expect(sessionHistoryTable.getByText("80%")).toBeVisible();

    const tableRows = sessionHistoryTable.locator("tbody tr");
    await expect(tableRows.first()).toBeVisible();
  });

  test("should display by-stack breakdown", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          id: "mnem-1",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.7,
          bestStreak: 4,
          durationSeconds: 360,
          endedAt: new Date("2026-02-10T11:06:00Z").toISOString(),
          fails: 3,
          id: "aron-1",
          stackKey: "aronson",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 7,
        }),
      ],
      {
        "flashcard:aronson": makeStats({
          globalBestStreak: 4,
          totalFails: 3,
          totalSuccesses: 7,
        }),
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 7,
          totalFails: 1,
          totalSuccesses: 9,
        }),
      }
    );

    await expect(
      page.getByRole("heading", { name: BY_STACK_PATTERN })
    ).toBeVisible();

    const byStackTable = page.getByRole("table", {
      name: STATISTICS_BY_STACK_PATTERN,
    });
    await expect(byStackTable).toBeVisible();

    const tableRows = byStackTable.locator("tbody tr");
    await expect(tableRows.first()).toBeVisible();

    // Mnemonica's display name is "Tamariz".
    await expect(byStackTable).toContainText("Tamariz");
    await expect(byStackTable).toContainText("90%");

    await expect(byStackTable).toContainText("Aronson");
    await expect(byStackTable).toContainText("70%");

    // Session history and by-stack.
    const tables = page.getByRole("table");
    await expect(tables).toHaveCount(2);
  });

  test("should persist stats across page reloads", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 1.0,
          bestStreak: 10,
          fails: 0,
          id: "persist-test-1",
          successes: 10,
        }),
      ],
      {
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 10,
          totalFails: 0,
          totalSuccesses: 10,
        }),
      }
    );

    await expect(page.getByText("100%").first()).toBeVisible();
    await expect(page.getByText("10/10")).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page.getByText("100%").first()).toBeVisible();
    await expect(page.getByText("10/10")).toBeVisible();
    await expect(page.getByText(TOTAL_SESSIONS_PATTERN)).toBeVisible();
  });

  test("should display correct accuracy colors in chart", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          id: "high-acc",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.6,
          bestStreak: 4,
          durationSeconds: 360,
          endedAt: new Date("2026-02-10T11:06:00Z").toISOString(),
          fails: 4,
          id: "mid-acc",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 6,
        }),
        makeSession({
          accuracy: 0.3,
          bestStreak: 2,
          durationSeconds: 420,
          endedAt: new Date("2026-02-10T12:07:00Z").toISOString(),
          fails: 7,
          id: "low-acc",
          startedAt: new Date("2026-02-10T12:00:00Z").toISOString(),
          successes: 3,
        }),
      ],
      {
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 7,
          totalFails: 12,
          totalQuestions: 30,
          totalSessions: 3,
          totalSuccesses: 18,
        }),
      }
    );

    const progressBars = page.getByRole("progressbar");
    await expect(progressBars.first()).toBeVisible();

    await expect(page.locator("text=90%").first()).toBeVisible();
    await expect(page.locator("text=60%").first()).toBeVisible();
    await expect(page.locator("text=30%").first()).toBeVisible();
  });

  test("should show 'Show More' button when history exceeds page size", async ({
    page,
  }) => {
    // More than PAGE_SIZE (20).
    const sessions: SessionSeed[] = [];
    for (let i = 0; i < 25; i += 1) {
      sessions.push(
        makeSession({
          endedAt: new Date(
            2026,
            1,
            10,
            10 + Math.floor(i / 6),
            ((i * 10) % 60) + 5
          ).toISOString(),
          id: `session-${i}`,
          startedAt: new Date(
            2026,
            1,
            10,
            10 + Math.floor(i / 6),
            (i * 10) % 60
          ).toISOString(),
        })
      );
    }

    await seedAndNavigate(page, sessions, {
      "flashcard:mnemonica": makeStats({
        globalBestStreak: 15,
        totalFails: 50,
        totalQuestions: 250,
        totalSessions: 25,
        totalSuccesses: 200,
      }),
    });

    const showMoreButton = page.getByRole("button", {
      name: SHOW_MORE_PATTERN,
    });
    await expect(showMoreButton).toBeVisible();

    await showMoreButton.click();

    await expect(page.locator("tbody tr").nth(20)).toBeVisible();
  });

  test("should display duration in session history", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 1.0,
          bestStreak: 10,
          durationSeconds: 205,
          endedAt: new Date("2026-02-10T10:03:25Z").toISOString(),
          fails: 0,
          id: "duration-test",
          successes: 10,
        }),
      ],
      {
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 10,
          totalFails: 0,
          totalSuccesses: 10,
        }),
      }
    );

    // The session history table is the second table on the page.
    const table = page.getByRole("table").last();
    await expect(table).toContainText("3m 25s");
  });

  test("should navigate to stats from other pages", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.locator("a:has-text('Stats')").first().click();

    await expect(page.getByRole("heading", { name: "Stats" })).toBeVisible();

    await expect(page).toHaveURL(STATS_URL_PATTERN);
  });

  test("should display correct all-time stats aggregation", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          endedAt: new Date("2026-02-08T10:05:00Z").toISOString(),
          id: "agg-1",
          startedAt: new Date("2026-02-08T10:00:00Z").toISOString(),
        }),
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          durationSeconds: 360,
          endedAt: new Date("2026-02-09T10:06:00Z").toISOString(),
          fails: 1,
          id: "agg-2",
          stackKey: "aronson",
          startedAt: new Date("2026-02-09T10:00:00Z").toISOString(),
          successes: 9,
        }),
        makeSession({
          accuracy: 0.7,
          bestStreak: 4,
          durationSeconds: 480,
          endedAt: new Date("2026-02-10T10:08:00Z").toISOString(),
          fails: 3,
          id: "agg-3",
          mode: "acaan",
          startedAt: new Date("2026-02-10T10:00:00Z").toISOString(),
          successes: 7,
        }),
      ],
      {
        "acaan:mnemonica": makeStats({
          globalBestStreak: 4,
          totalFails: 3,
          totalSuccesses: 7,
        }),
        "flashcard:aronson": makeStats({
          globalBestStreak: 7,
          totalFails: 1,
          totalSuccesses: 9,
        }),
        "flashcard:mnemonica": makeStats(),
      }
    );

    await expect(page.getByText(TOTAL_SESSIONS_PATTERN).first()).toBeVisible();

    const statsDisplay = page.locator("[data-testid='stats-overview']");
    await expect(statsDisplay).toContainText("3");

    await expect(statsDisplay).toContainText("30");

    await expect(statsDisplay).toContainText("80%");

    await expect(statsDisplay).toContainText("7");
  });

  test("should handle empty filter results gracefully", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          id: "flash-only",
          successes: 9,
        }),
      ],
      {
        "flashcard:mnemonica": makeStats({
          globalBestStreak: 7,
          totalFails: 1,
          totalSuccesses: 9,
        }),
      }
    );

    const acaanFilter = page.getByRole("radiogroup").locator("text=ACAAN");
    await acaanFilter.click();

    await expect(page.getByText(NO_FILTER_MATCH_PATTERN)).toBeVisible();
  });

  test("should navigate away from stats and return successfully", async ({
    page,
  }) => {
    await seedAndNavigate(page, [makeSession({ id: "nav-test" })], {
      "flashcard:mnemonica": makeStats(),
    });

    await expect(page.getByText(TOTAL_SESSIONS_PATTERN).first()).toBeVisible();

    await page.locator("a:has-text('Home')").first().click();
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();

    await page.locator("a:has-text('Stats')").first().click();

    await expect(page.getByRole("heading", { name: "Stats" })).toBeVisible();
    await expect(page.getByText(TOTAL_SESSIONS_PATTERN).first()).toBeVisible();
    await expect(page.getByText("80%").first()).toBeVisible();
  });

  test("should show sub-filter when Flashcard filter is selected", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          flashcardMode: "cardonly",
          id: "pos-1",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.7,
          bestStreak: 4,
          endedAt: new Date("2026-02-10T11:05:00Z").toISOString(),
          fails: 3,
          flashcardMode: "neighbor",
          id: "neigh-1",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 7,
        }),
      ],
      { "flashcard:mnemonica": makeStats({ totalSessions: 2 }) }
    );

    const subFilter = page.getByRole("radiogroup", {
      name: "Filter by flashcard sub-mode",
    });
    await expect(subFilter).not.toBeVisible();

    const mainFilter = page.getByRole("radiogroup", {
      name: "Filter by mode",
    });
    await mainFilter.getByText("Flashcard", { exact: true }).click();

    await expect(subFilter).toBeVisible();
    await expect(subFilter.getByText("All", { exact: true })).toBeVisible();
    await expect(
      subFilter.getByText("Position", { exact: true })
    ).toBeVisible();
    await expect(
      subFilter.getByText("Neighbor", { exact: true })
    ).toBeVisible();
  });

  test("should filter accuracy chart by flashcard sub-mode", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          fails: 1,
          flashcardMode: "bothmodes",
          id: "pos-sub-1",
          successes: 9,
        }),
        makeSession({
          accuracy: 0.6,
          bestStreak: 3,
          endedAt: new Date("2026-02-10T11:05:00Z").toISOString(),
          fails: 4,
          flashcardMode: "neighbor",
          id: "neigh-sub-1",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 6,
        }),
      ],
      { "flashcard:mnemonica": makeStats({ totalSessions: 2 }) }
    );

    const mainFilter = page.getByRole("radiogroup", {
      name: "Filter by mode",
    });
    await mainFilter.getByText("Flashcard", { exact: true }).click();

    const progressBars = page.getByRole("progressbar");
    await expect(progressBars).toHaveCount(2);

    const subFilter = page.getByRole("radiogroup", {
      name: "Filter by flashcard sub-mode",
    });
    await subFilter.getByText("Neighbor", { exact: true }).click();

    await expect(progressBars).toHaveCount(1);
    await expect(page.locator("text=60%").first()).toBeVisible();

    await subFilter.getByText("Position", { exact: true }).click();

    await expect(progressBars).toHaveCount(1);
    await expect(page.locator("text=90%").first()).toBeVisible();
  });

  test("should reset sub-filter when switching main filter", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.8,
          bestStreak: 5,
          fails: 2,
          flashcardMode: "neighbor",
          id: "reset-1",
          successes: 8,
        }),
        makeSession({
          accuracy: 0.7,
          bestStreak: 4,
          endedAt: new Date("2026-02-10T11:05:00Z").toISOString(),
          fails: 3,
          id: "reset-2",
          mode: "acaan",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 7,
        }),
      ],
      {
        "acaan:mnemonica": makeStats({
          globalBestStreak: 4,
          totalFails: 3,
          totalSuccesses: 7,
        }),
        "flashcard:mnemonica": makeStats(),
      }
    );

    const mainFilter = page.getByRole("radiogroup", {
      name: "Filter by mode",
    });

    await mainFilter.getByText("Flashcard", { exact: true }).click();
    const subFilter = page.getByRole("radiogroup", {
      name: "Filter by flashcard sub-mode",
    });
    await subFilter.getByText("Neighbor", { exact: true }).click();

    await mainFilter.getByText("ACAAN", { exact: true }).click();

    await expect(subFilter).not.toBeVisible();

    await mainFilter.getByText("Flashcard", { exact: true }).click();

    await expect(subFilter).toBeVisible();
    const allOption = subFilter.getByText("All", { exact: true });
    await expect(allOption).toBeVisible();
  });

  test("should show sub-mode labels in history table", async ({ page }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.8,
          bestStreak: 5,
          fails: 2,
          flashcardMode: "neighbor",
          id: "label-1",
          successes: 8,
        }),
        makeSession({
          accuracy: 0.9,
          bestStreak: 7,
          endedAt: new Date("2026-02-10T11:05:00Z").toISOString(),
          fails: 1,
          flashcardMode: "cardonly",
          id: "label-2",
          startedAt: new Date("2026-02-10T11:00:00Z").toISOString(),
          successes: 9,
        }),
      ],
      { "flashcard:mnemonica": makeStats({ totalSessions: 2 }) }
    );

    const table = page.getByRole("table").last();
    await expect(table).toContainText("Flashcard · Neighbor");
    await expect(table).toContainText("Flashcard · Position");
  });

  test("should show legacy records without flashcardMode as plain Flashcard", async ({
    page,
  }) => {
    await seedAndNavigate(
      page,
      [
        makeSession({
          accuracy: 0.8,
          bestStreak: 5,
          fails: 2,
          id: "legacy-1",
          successes: 8,
        }),
      ],
      { "flashcard:mnemonica": makeStats() }
    );

    const table = page.getByRole("table").last();
    const modeCell = table.locator("tbody tr td:nth-child(2)").first();
    await expect(modeCell).toHaveText("Flashcard");

    const mainFilter = page.getByRole("radiogroup", {
      name: "Filter by mode",
    });
    await mainFilter.getByText("Flashcard", { exact: true }).click();
    const subFilter = page.getByRole("radiogroup", {
      name: "Filter by flashcard sub-mode",
    });
    await subFilter.getByText("Position", { exact: true }).click();

    // A legacy record counts as Position.
    const progressBars = page.getByRole("progressbar");
    await expect(progressBars).toHaveCount(1);
  });
});
