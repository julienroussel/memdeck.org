import { expect } from "@playwright/test";
import { baseURL } from "./config";
import {
  CORRECT_ANSWERS_PATTERN,
  INCORRECT_ANSWERS_PATTERN,
} from "./fixtures/patterns";
import { test } from "./fixtures/test-setup";

const HOME_URL_PATTERN = /\/$/u;
const FLASHCARD_URL_PATTERN = /\/flashcard\/?$/u;
const ACAAN_URL_PATTERN = /\/acaan\/?$/u;
const TOOLBOX_URL_PATTERN = /\/toolbox\/?$/u;
const RESOURCES_URL_PATTERN = /\/resources\/?$/u;

test.describe("Error Scenarios - RequireStack Guard", () => {
  test("should show no-stack message when navigating to flashcard without selected stack", async ({
    page,
  }) => {
    await page.goto("/flashcard");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should show no-stack message when navigating to ACAAN without selected stack", async ({
    page,
  }) => {
    await page.goto("/acaan");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(ACAAN_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should show no-stack message when navigating to toolbox without selected stack", async ({
    page,
  }) => {
    await page.goto("/toolbox");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should show no-stack message when stack is cleared after navigation", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);

    await page.evaluate(() => {
      localStorage.removeItem("memdeck-app-stack");
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });
});

test.describe("Error Scenarios - Invalid localStorage Data", () => {
  test("should handle corrupted session history JSON gracefully", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-session-history", "{invalid json");
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    await expect(successBadge).toBeVisible();
    await expect(failBadge).toBeVisible();
  });

  test("should handle corrupted all-time stats JSON gracefully", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem(
        "memdeck-app-all-time-stats",
        '{"invalid": "json" [missing closing brace'
      );
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should handle non-JSON string in flashcard option gracefully", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-flashcard-option", "not-json-value");
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should handle array type in place of expected object in localStorage", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-session-history", "[]");
      localStorage.setItem("memdeck-app-all-time-stats", '"string"');
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("redford");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should handle null and undefined values in localStorage", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-flashcard-option", "null");
      localStorage.setItem("memdeck-app-session-history", "undefined");
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("particle");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });
});

test.describe("Error Scenarios - Invalid Stack Key", () => {
  test("should handle invalid stack key in localStorage", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem(
        "memdeck-app-stack",
        JSON.stringify("nonexistent-stack")
      );
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("");

    await expect(
      page.getByText("Pick a stack below to get started", { exact: false })
    ).toBeVisible();
  });

  test("should show no-stack message on protected pages when stack key becomes invalid", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();
    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);

    await page.evaluate(() => {
      localStorage.setItem(
        "memdeck-app-stack",
        JSON.stringify("invalid-stack-key")
      );
    });

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should handle malformed JSON for stack key", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-stack", "{broken json");
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
    await expect(
      page.getByText("Pick a stack below to get started", { exact: false })
    ).toBeVisible();
  });

  test("should handle non-string stack key values", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify(12_345));
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("");
  });
});

test.describe("Error Scenarios - Direct URL Navigation", () => {
  test("should allow direct navigation to home page", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(HOME_URL_PATTERN);
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
  });

  test("should allow direct navigation to resources page", async ({ page }) => {
    await page.goto("/resources");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(RESOURCES_URL_PATTERN);
    await expect(
      page.getByRole("heading", { level: 1, name: "Memorized Deck Resources" })
    ).toBeVisible();
  });

  test("should handle direct navigation to non-existent route", async ({
    page,
  }) => {
    await page.goto("/this-route-does-not-exist");

    await page.waitForLoadState("networkidle");

    // Both the dev and preview servers fall back to index.html, and the
    // router's catch-all route redirects to home.
    await expect(page).toHaveURL(HOME_URL_PATTERN);
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();

    await page.locator("#main-nav a:has-text('Home')").click();
    await expect(page).toHaveURL(HOME_URL_PATTERN);
  });

  test("should handle browser back button from protected route without stack", async ({
    page,
  }) => {
    await page.goto("/flashcard");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();

    await page.locator("#main-nav a:has-text('Resources')").click();

    await page.goBack();

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should show no-stack message on forward navigation after clearing stack", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();
    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);

    await page.goBack();
    await expect(page).toHaveURL(HOME_URL_PATTERN);

    await page.evaluate(() => {
      localStorage.removeItem("memdeck-app-stack");
    });
    await page.reload();
    await page.waitForLoadState("networkidle");

    await page.goForward();
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });
});

test.describe("Error Scenarios - Edge Cases", () => {
  test("should handle rapid stack switching", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const stackPicker = page.locator("[data-testid='stack-picker']").first();
    const stacks = [
      "mnemonica",
      "aronson",
      "redford",
      "particle",
      "elephant",
      "infinity",
      "intuitiva",
      "memorandum",
    ];

    for (const stackKey of stacks) {
      await stackPicker.selectOption(stackKey);
    }

    await expect(stackPicker).toHaveValue("memorandum");

    await page.locator("#main-nav a:has-text('Flashcard')").click();
    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
  });

  test("should handle extremely large localStorage data gracefully", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      const stacks = [
        "mnemonica",
        "aronson",
        "memorandum",
        "redford",
        "particle",
        "elephant",
        "infinity",
        "intuitiva",
      ];
      const modes = ["flashcard", "acaan"];
      const largeArray = Array.from({ length: 1000 }).map((_, i) => {
        const startedAt = new Date(
          Date.now() - (1000 - i) * 60_000
        ).toISOString();
        const endedAt = new Date(
          Date.now() - (1000 - i) * 60_000 + 300_000
        ).toISOString();
        return {
          accuracy: 66.67,
          bestStreak: 5,
          config: { totalQuestions: 20, type: "structured" },
          durationSeconds: 300,
          endedAt,
          fails: 5,
          id: `session-${i}`,
          mode: modes[i % modes.length],
          questionsCompleted: 15,
          stackKey: stacks[i % stacks.length],
          startedAt,
          successes: 10,
        };
      });
      localStorage.setItem(
        "memdeck-app-session-history",
        JSON.stringify(largeArray)
      );
    });

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should handle empty string in localStorage for required fields", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-stack", '""');
      localStorage.setItem("memdeck-app-flashcard-option", '""');
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByText("Pick a stack below to get started", { exact: false })
    ).toBeVisible();

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should handle whitespace-only values in localStorage", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.evaluate(() => {
      localStorage.setItem("memdeck-app-stack", JSON.stringify("   "));
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("");
  });

  test("should handle page reload during active flashcard session", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    const cardSpreadItems = page.locator(".cardSpreadCard");
    await expect(cardSpreadItems.first()).toBeVisible();
    await cardSpreadItems.last().click({ force: true });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    await expect(successBadge).toBeVisible();
    await expect(failBadge).toBeVisible();
  });

  test("should handle multiple tabs with different stack selections", async ({
    browser,
  }) => {
    // Use a single browser context so both pages share localStorage
    const context = await browser.newContext({ baseURL });

    const page1 = await context.newPage();
    await page1.goto("/");
    await page1.waitForLoadState("networkidle");

    await page1
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    const page2 = await context.newPage();
    await page2.goto("/");
    await page2.waitForLoadState("networkidle");

    await page2
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    await page1.reload();
    await page1.waitForLoadState("networkidle");

    await expect(
      page1.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("aronson");
    await expect(
      page2.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("aronson");

    await page1.locator("a:has-text('Flashcard')").first().click();
    await expect(page1).toHaveURL(FLASHCARD_URL_PATTERN);

    await page2.locator("a:has-text('Flashcard')").first().click();
    await expect(page2).toHaveURL(FLASHCARD_URL_PATTERN);

    await context.close();
  });
});

const ABOUT_CHUNK_PATTERN = /\/about[.-]/u;
const ABOUT_DEV_MODULE_PATTERN = /\/src\/pages\/about/u;

test.describe("Error Scenarios - Error Boundary Fallback", () => {
  test("should render error fallback when a lazy-loaded page fails to load", async ({
    page,
  }) => {
    // Production builds serve "about-HASH.js"; the Vite dev server serves
    // "/src/pages/about.tsx".
    await page.route(
      (url) => {
        const path = url.pathname + url.search;
        return (
          ABOUT_CHUNK_PATTERN.test(path) || ABOUT_DEV_MODULE_PATTERN.test(path)
        );
      },
      (route) => {
        route.fulfill({
          body: 'throw new Error("Simulated chunk error");',
          contentType: "application/javascript",
        });
      }
    );

    // Client-side navigation loads the lazy chunk via JS; page.goto would
    // serve pre-rendered HTML.
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page.locator("#main-nav a:has-text('About')").click();

    await expect(
      page.getByRole("heading", { name: "Something went wrong" })
    ).toBeVisible();
    await expect(
      page.getByText(
        "An unexpected error occurred. Please try again or refresh the page."
      )
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});
