import { expect } from "@playwright/test";
import { COLOR_SCHEME_LSK } from "../src/constants";
import {
  CORRECT_ANSWERS_PATTERN,
  INCORRECT_ANSWERS_PATTERN,
} from "./fixtures/patterns";
import { readCount } from "./fixtures/read-count";
import { test } from "./fixtures/test-setup";

const FLASHCARD_URL_PATTERN = /\/flashcard\/?$/u;

test.describe("User Journeys", () => {
  test("should complete first-time user onboarding flow", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
    await expect(
      page.getByText("Pick a stack below to get started", { exact: false })
    ).toBeVisible();

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("mnemonica");

    // Mnemonica's display name is "Tamariz".
    await expect(page.getByRole("main").getByText("Tamariz")).toBeVisible();

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(page).toHaveURL(FLASHCARD_URL_PATTERN);
    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should support typical user training session", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
    const scoreBadges = page.locator("main .mantine-Badge-root");
    await expect(scoreBadges).toHaveCount(2);

    for (let i = 0; i < 5; i += 1) {
      await expect(page.locator(".cardSpreadCard").first()).toBeVisible();

      // force:true because spread cards overlap.
      await page.locator(".cardSpreadCard").last().click({ force: true });
    }

    await expect
      .poll(
        async () =>
          (await readCount(page.getByText(CORRECT_ANSWERS_PATTERN))) +
          (await readCount(page.getByText(INCORRECT_ANSWERS_PATTERN)))
      )
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Flashcard settings" }).click();
    const secondarySelector = page.getByRole("radiogroup", {
      name: "Position mode variant",
    });
    await secondarySelector.getByText("Card").click();
    await page.getByRole("button", { name: "Flashcard settings" }).click();

    const mode = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-flashcard-option");
      return value ? JSON.parse(value) : null;
    });
    expect(mode).toBe("cardonly");
  });

  test("should allow user to switch decks mid-session", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    // force:true because spread cards overlap.
    const cardSpreadItems = page.locator(".cardSpreadCard");
    await expect(cardSpreadItems.first()).toBeVisible();
    await cardSpreadItems.last().click({ force: true });

    await page.locator("#main-nav a:has-text('Home')").click();
    await expect(
      page.getByRole("heading", { name: "Ready to train?" })
    ).toBeVisible();

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("redford");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    const scoreBadges = page.locator("main .mantine-Badge-root");
    await expect(scoreBadges).toHaveCount(2);
    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();
  });

  test("should allow user to explore all pages when stack is selected", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("particle");

    const pages = [
      { heading: "Flashcard", link: "Flashcard" },
      { heading: "ACAAN", link: "ACAAN" },
      { heading: "Toolbox", link: "Toolbox" },
      { heading: "Memorized Deck Resources", link: "Resources" },
    ];

    for (const { heading, link } of pages) {
      await page.locator(`#main-nav a:has-text('${link}')`).click();

      await expect(
        page.getByRole("heading", { level: 1, name: heading })
      ).toBeVisible();

      await page.locator("#main-nav a:has-text('Home')").click();
      await expect(
        page.getByRole("heading", { name: "Ready to train?" })
      ).toBeVisible();

      await expect(
        page.locator("[data-testid='stack-picker']").first()
      ).toHaveValue("particle");
    }
  });

  test("should handle user toggling theme multiple times", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Use hidden input for checking state, visible track for clicking
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    let isLight = await themeSwitch.isChecked();

    for (let i = 0; i < 4; i += 1) {
      await themeSwitchTrack.click();
      isLight = !isLight;

      await expect(themeSwitch).toBeChecked({ checked: isLight });

      const currentState = await themeSwitch.isChecked();
      expect(currentState).toBe(isLight);
    }

    // The color scheme is stored as a plain string, not JSON.
    const scheme = await page.evaluate(
      (key) => localStorage.getItem(key),
      COLOR_SCHEME_LSK
    );

    const expectedScheme = isLight ? "light" : "dark";
    expect(scheme).toBe(expectedScheme);
  });

  test("should work properly on smaller screens", async ({ page }) => {
    await page.setViewportSize({ height: 667, width: 375 });

    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();

    // On mobile, the stack picker may sit in the collapsed nav.
    const burgerButton = page.locator(".mantine-Burger-root");
    if (await burgerButton.isVisible()) {
      await burgerButton.click();
      await expect(
        page.locator("[data-testid='stack-picker']").first()
      ).toBeVisible();
    }

    const select = page.locator("[data-testid='stack-picker']").first();
    await expect(select).toBeVisible();

    await select.selectOption("mnemonica");

    if (await burgerButton.isVisible()) {
      const flashcardLink = page.locator("#main-nav a:has-text('Flashcard')");
      if (!(await flashcardLink.isVisible())) {
        await burgerButton.click();
        await expect(flashcardLink).toBeVisible();
      }
    }

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await expect(
      page.getByRole("heading", { name: "Flashcard" })
    ).toBeVisible();

    await expect(page.locator(".cardSpreadCard")).not.toHaveCount(0);

    const scoreBadges = page.locator("main .mantine-Badge-root");
    await expect(scoreBadges).toHaveCount(2);
  });

  test("should handle user returning after period of inactivity", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("memorandum");

    await page.locator("#main-nav a:has-text('Flashcard')").click();

    await page.getByRole("button", { name: "Flashcard settings" }).click();
    const secondarySelector = page.getByRole("radiogroup", {
      name: "Position mode variant",
    });
    await secondarySelector.getByText("Number").click();
    await page.getByRole("button", { name: "Flashcard settings" }).click();

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("memorandum");

    const mode = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-flashcard-option");
      return value ? JSON.parse(value) : null;
    });
    expect(mode).toBe("numberonly");
  });
});
