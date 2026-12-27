import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { SPOT_CHECK_MODE_LSK, STACK_LIMITS_LSK } from "../src/constants";
import type { StackLimitsRecord } from "../src/types/stack-limits";
import {
  CORRECT_ANSWERS_PATTERN,
  INCORRECT_ANSWERS_PATTERN,
} from "./fixtures/patterns";
import { readCount } from "./fixtures/read-count";
import { test } from "./fixtures/test-setup";

const SWAPPED_CARDS_PATTERN = /swapped cards/iu;
const START_PRESET_PATTERN = /^Start \d+ question session$/u;

// Narrows Mnemonica to positions 1-17, so the session popover adds a 17
// preset to the four fixed ones.
const setSeventeenCardRange = async (page: Page): Promise<void> => {
  await page.evaluate(
    ([key, value]) => {
      window.localStorage.setItem(key, value);
    },
    [
      STACK_LIMITS_LSK,
      JSON.stringify({
        mnemonica: { end: 17, start: 1 },
      } satisfies StackLimitsRecord),
    ] as const
  );
  await page.reload();
  await page.waitForLoadState("networkidle");
};

const hasHorizontalOverflow = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth > el.clientWidth;
  });

test.describe("Spot Check Training", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    // Pin the mode: the variant-specific assertions below rely on "missing".
    await page.evaluate(
      ([key, value]) => {
        window.localStorage.setItem(key, value);
      },
      [SPOT_CHECK_MODE_LSK, JSON.stringify("missing")] as const
    );

    await page.goto("/spot-check/");
    await page.waitForLoadState("networkidle");
  });

  test("loads the spot-check page with title, instruction, and card spread", async ({
    page,
  }) => {
    await expect(
      page.getByRole("heading", { name: "Spot Check" })
    ).toBeVisible();

    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    await expect(successBadge).toHaveText("Correct answers: 0");
    await expect(failBadge).toHaveText("Incorrect answers: 0");

    // Exact: the settings dropdown stays mounted, and its hidden mode description contains it.
    await expect(
      page.getByText("Tap next to the gap", { exact: true })
    ).toBeVisible();

    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();
    // "missing" removes one card from the 52.
    await expect(page.locator(".cardSpreadCard")).toHaveCount(51);
  });

  test("surfaces a notification and updates the score when a card in the spread is tapped", async ({
    page,
  }) => {
    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();

    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    const cardSpreadItems = page.locator(".cardSpreadCard");

    // dispatchEvent bypasses hit-testing: spread cards overlap each other and
    // earlier notifications can sit over the spread.
    await cardSpreadItems.first().dispatchEvent("click");

    await expect(page.getByRole("alert").first()).toBeVisible();

    // Branch-agnostic on purpose: a first-card tap is correct about 1 in 17, so asserting
    // success or failure would flake.
    await expect
      .poll(
        async () =>
          (await readCount(successBadge)) + (await readCount(failBadge))
      )
      .toBe(1);
  });

  test("starts a fresh session at zero after leaving for home and coming back", async ({
    page,
  }) => {
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);

    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();
    await page.locator(".cardSpreadCard").first().dispatchEvent("click");
    await expect
      .poll(
        async () =>
          (await readCount(successBadge)) + (await readCount(failBadge))
      )
      .toBe(1);

    await page.locator("#main-nav a:has-text('Home')").click();
    await expect(
      page.getByRole("heading", { name: "Ready to train?" })
    ).toBeVisible();

    // Unmount saved the open session, so the new mount starts a fresh one at
    // zero.
    await page.goto("/spot-check/");
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { name: "Spot Check" })
    ).toBeVisible();
    await expect(successBadge).toHaveText("Correct answers: 0");
    await expect(failBadge).toHaveText("Incorrect answers: 0");
    await expect(page.locator(".cardSpreadCard").first()).toBeVisible();
  });

  test("switching the spot-check mode in settings persists to localStorage", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Spot Check settings" }).click();

    const swappedRadio = page.getByRole("radio", {
      name: SWAPPED_CARDS_PATTERN,
    });
    await expect(swappedRadio).toBeVisible();
    await swappedRadio.click();

    const persistedMode = await page.evaluate((key): unknown => {
      const value = window.localStorage.getItem(key);
      return value ? JSON.parse(value) : null;
    }, SPOT_CHECK_MODE_LSK);
    expect(persistedMode).toBe("swapped");

    await expect(page.getByText("Tap either swapped card")).toBeVisible();
  });

  test("offers every session preset plus the range size on a 17-card range", async ({
    page,
  }) => {
    await setSeventeenCardRange(page);

    await page.getByRole("button", { name: "Start a session" }).click();

    await expect(
      page
        .getByRole("dialog")
        .getByRole("button", { name: START_PRESET_PATTERN })
    ).toHaveText(["10", "17", "20", "30", "52"]);
  });

  test("opens the session and settings popovers without horizontal overflow at 320 px", async ({
    page,
  }) => {
    await page.setViewportSize({ height: 640, width: 320 });
    await setSeventeenCardRange(page);

    await page.getByRole("button", { name: "Start a session" }).click();
    await expect(
      page.getByRole("button", { name: "Start 52 question session" })
    ).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);

    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Spot Check settings" }).click();
    await expect(
      page.getByRole("radio", { name: SWAPPED_CARDS_PATTERN })
    ).toBeVisible();
    expect(await hasHorizontalOverflow(page)).toBe(false);
  });
});
