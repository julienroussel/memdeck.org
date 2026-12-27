import { expect } from "@playwright/test";
import { STACK_LIMITS_LSK } from "../src/constants";
import type { StackLimitsRecord } from "../src/types/stack-limits";
import {
  CORRECT_ANSWERS_PATTERN,
  INCORRECT_ANSWERS_PATTERN,
} from "./fixtures/patterns";
import { readCount } from "./fixtures/read-count";
import { test } from "./fixtures/test-setup";

const RANGE_TOO_SMALL_TEXT_REGEX = /Distance training needs at least 6 cards/u;

test.describe("Distance Number Training", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.goto("/distance/");
    await page.waitForLoadState("networkidle");
  });

  test("loads the distance page with title and zeroed score badges", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { name: "Distance" })).toBeVisible();
    await expect(page.getByText(CORRECT_ANSWERS_PATTERN)).toHaveText(
      "Correct answers: 0"
    );
    await expect(page.getByText(INCORRECT_ANSWERS_PATTERN)).toHaveText(
      "Incorrect answers: 0"
    );
  });

  test("opens the settings popover with mode + convention selectors", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Distance settings" }).click();

    const modeSelector = page.getByRole("radiogroup", {
      name: "Distance mode",
    });
    await expect(modeSelector).toBeVisible();
    await expect(modeSelector.getByText("Compute")).toBeVisible();
    await expect(modeSelector.getByText("Apply")).toBeVisible();
    await expect(modeSelector.getByText("Both")).toBeVisible();

    const conventionSelector = page.getByRole("radiogroup", {
      name: "Distance convention",
    });
    await expect(conventionSelector).toBeVisible();
    await expect(conventionSelector.getByText("Cyclic")).toBeVisible();
    await expect(conventionSelector.getByText("Signed")).toBeVisible();
  });

  test("renders prompt cards and choices on first load", async ({ page }) => {
    await expect(page.getByTestId("distance-prompt-card")).toBeVisible();
    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();
    // Compute and apply rounds both produce at least 5 choices.
    await expect(page.locator(".cardSpreadCard").nth(4)).toBeAttached();
  });

  test("switching to compute mode produces two prompt cards", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Distance settings" }).click();
    const modeSelector = page.getByRole("radiogroup", {
      name: "Distance mode",
    });
    await modeSelector.getByText("Compute").click();
    // Clicking outside closes the popover.
    await page.locator("body").click({ position: { x: 10, y: 10 } });

    await expect(page.getByTestId("distance-prompt-card")).toBeVisible();
    await expect(page.getByTestId("distance-target-card")).toBeVisible();
  });

  test("switching to apply mode produces a single prompt card and an offset badge", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Distance settings" }).click();
    const modeSelector = page.getByRole("radiogroup", {
      name: "Distance mode",
    });
    await modeSelector.getByText("Apply").click();
    await page.locator("body").click({ position: { x: 10, y: 10 } });

    await expect(page.getByTestId("distance-prompt-card")).toBeVisible();
    await expect(page.getByTestId("distance-offset-badge")).toBeVisible();
    await expect(page.getByTestId("distance-target-card")).toHaveCount(0);
  });

  test("clicking choices exercises both correct and incorrect score paths", async ({
    page,
  }) => {
    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();

    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    const cardSpreadItems = page.locator(".cardSpreadCard");

    // Cycling every position guarantees a correct hit per round, so ATTEMPTS
    // must be at least the spread size.
    const itemCount = await cardSpreadItems.count();
    expect(itemCount).toBeGreaterThan(0);
    const ATTEMPTS = 8;
    expect(itemCount).toBeLessThanOrEqual(ATTEMPTS);

    for (let i = 0; i < ATTEMPTS; i += 1) {
      // Every click scores a success or a fail, so the total rises per click.
      const beforeTotal =
        (await readCount(successBadge)) + (await readCount(failBadge));

      // dispatchEvent bypasses hit-testing: overlapping spread cards and the
      // accumulating wrong-answer toasts intercept a coordinate click, even
      // with force:true.
      await cardSpreadItems.nth(i % itemCount).dispatchEvent("click");

      // The badges share the game state: once they advance, the click's result
      // is committed (round advanced or not), so the next click cannot race it.
      await expect
        .poll(
          async () =>
            (await readCount(successBadge)) + (await readCount(failBadge))
        )
        .toBeGreaterThan(beforeTotal);
    }

    await expect(async () => {
      const successCount = await readCount(successBadge);
      const failCount = await readCount(failBadge);
      expect(successCount).toBeGreaterThan(0);
      expect(failCount).toBeGreaterThan(0);
    }).toPass();
  });

  test("shows the range-too-small banner when limits are set to fewer than 6 cards", async ({
    page,
  }) => {
    // The Stack Range slider has no preset under 6 cards, so set it directly.
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [
        STACK_LIMITS_LSK,
        JSON.stringify({
          mnemonica: { end: 5, start: 1 },
        } satisfies StackLimitsRecord),
      ] as const
    );

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page.getByText(RANGE_TOO_SMALL_TEXT_REGEX)).toBeVisible();
    await expect(page.locator(".cardSpreadCard")).toHaveCount(0);
  });
});
