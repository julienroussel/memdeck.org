import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

const WHATS_NEW_URL_PATTERN = /\/whats-new\/?$/u;
const WHATS_NEW_HEADING = /what.?s new/iu;
const NON_EMPTY_PATTERN = /.+/u;

test.describe("What's New page", () => {
  test("loads and lists changelog entries with localized dates", async ({
    page,
  }) => {
    await page.goto("/whats-new/");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(WHATS_NEW_URL_PATTERN);
    await expect(
      page.getByRole("heading", { level: 1, name: WHATS_NEW_HEADING })
    ).toBeVisible();

    const times = page.locator("time");
    await expect(times).not.toHaveCount(0);
    await expect(times.first()).toBeVisible();
    await expect(times.first()).toHaveAttribute("datetime", NON_EMPTY_PATTERN);
    // Only the year is timezone-safe in the localized render.
    await expect(times.first()).toContainText("2026");
  });

  test("reflows on a narrow mobile viewport without horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ height: 667, width: 375 });
    await page.goto("/whats-new/");
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { level: 1, name: WHATS_NEW_HEADING })
    ).toBeVisible();
    await expect(page.locator("time").first()).toBeVisible();

    const hasHorizontalOverflow = await page.evaluate(() => {
      const el = document.documentElement;
      return el.scrollWidth > el.clientWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);
  });

  test("nav 'New' badge shows on a fresh profile and clears after opening the page", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    const whatsNewNav = page
      .locator("#main-nav")
      .getByRole("link", { name: WHATS_NEW_HEADING });
    await expect(whatsNewNav).toBeVisible();
    await expect(whatsNewNav.getByText("New", { exact: true })).toBeVisible();
    await expect(whatsNewNav.getByText("Unseen updates")).toBeAttached();

    await whatsNewNav.click();
    await expect(page).toHaveURL(WHATS_NEW_URL_PATTERN);

    // No reload: the navbar clears through the same-tab dispatch.
    const navAfter = page
      .locator("#main-nav")
      .getByRole("link", { name: WHATS_NEW_HEADING });
    await expect(navAfter.getByText("New", { exact: true })).toHaveCount(0);
    await expect(
      page.locator("#main-nav").getByText("Unseen updates")
    ).toHaveCount(0);
  });
});
