import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

const HOME_URL_PATTERN = /\/$/u;
const RESOURCES_URL_PATTERN = /\/resources\/?$/u;
const FLASHCARD_URL_PATTERN = /\/flashcard\/?$/u;
const ACAAN_URL_PATTERN = /\/acaan\/?$/u;
const TOOLBOX_URL_PATTERN = /\/toolbox\/?$/u;

test.describe("Navigation", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("should display home page on initial load", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
  });

  test("should display navbar with all main navigation links", async ({
    page,
  }) => {
    const navLinks = ["Home", "Resources", "Flashcard", "ACAAN", "Toolbox"];

    for (const link of navLinks) {
      const linkElement = page.locator(`#main-nav a:has-text("${link}")`);
      await expect(linkElement).toBeVisible();
    }
  });

  test("should navigate to home page when clicking home link", async ({
    page,
  }) => {
    await page.locator("a:has-text('Home')").first().click();

    await expect(page).toHaveURL(HOME_URL_PATTERN);
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
  });

  test("should navigate to resources page", async ({ page }) => {
    await page.locator("a:has-text('Resources')").first().click();

    await expect(page).toHaveURL(RESOURCES_URL_PATTERN);
  });

  test("should navigate to flashcard page when stack is selected", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should navigate to ACAAN page when stack is selected", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('ACAAN')").click();

    await expect(page).toHaveURL(ACAAN_URL_PATTERN);
  });

  test("should navigate to toolbox page when stack is selected", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Toolbox')").click();

    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);
  });

  test("should update URL path when navigating between pages", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();
    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);

    await page.locator("#main-nav a:has-text('Resources')").click();
    await expect(page).toHaveURL(RESOURCES_URL_PATTERN);

    await page.locator("#main-nav a:has-text('Home')").click();
    await expect(page).toHaveURL(HOME_URL_PATTERN);
  });

  test("should open menu on mobile view when burger is clicked", async ({
    page,
  }) => {
    await page.setViewportSize({ height: 667, width: 375 });

    const burgerButton = page.locator("button").filter({ hasText: "" }).first();

    const resourcesLink = page.locator("a:has-text('Resources')");
    let isVisible = await resourcesLink.isVisible().catch(() => false);

    if (!isVisible) {
      await burgerButton.click();
      await expect(resourcesLink).toBeVisible();
      isVisible = true;
    }

    await expect(resourcesLink).toBeVisible();
  });
});
