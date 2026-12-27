import { expect } from "@playwright/test";
import {
  COLOR_SCHEME_LSK,
  SELECTED_STACK_LSK,
  SESSION_HISTORY_LSK,
} from "../src/constants";
import { test } from "./fixtures/test-setup";

test.describe("localStorage Persistence", () => {
  test("should save and restore stack selection", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    const savedStack = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack")
    );
    expect(savedStack).toBe('"aronson"');

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("aronson");

    await expect(page.getByRole("main").getByText("Aronson")).toBeVisible();
  });

  test("should save and restore flashcard mode", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("a:has-text('Flashcard')").first().click();

    await page.getByRole("button", { name: "Flashcard settings" }).click();
    const secondarySelector = page.getByRole("radiogroup", {
      name: "Position mode variant",
    });
    await secondarySelector.getByText("Card").click();

    const savedMode = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-flashcard-option")
    );
    expect(savedMode).toBe('"cardonly"');

    await page.getByRole("button", { name: "Flashcard settings" }).click();
    await page.reload();
    await page.waitForLoadState("networkidle");

    const mode = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-flashcard-option")
    );
    expect(mode).toBe('"cardonly"');
  });

  test("should save and restore color scheme", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Mantine hides the checkbox, so click the switch track.
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();
    const themeSwitchInput = page.locator("input[type='checkbox']").first();
    const isLight = await themeSwitchInput.isChecked();

    if (isLight) {
      await themeSwitchTrack.click();
      await expect(themeSwitchInput).not.toBeChecked();
    }

    // The color scheme is stored as a plain string, not JSON.
    const savedScheme = await page.evaluate(
      (key) => localStorage.getItem(key),
      COLOR_SCHEME_LSK
    );
    expect(savedScheme).toBe("dark");

    await page.reload();
    await page.waitForLoadState("networkidle");

    const reloadedSwitch = page.locator("input[type='checkbox']").first();
    await expect(reloadedSwitch).toBeChecked({ checked: !isLight });
  });

  test("should maintain multiple settings together", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("redford");

    await page.locator("a:has-text('Flashcard')").first().click();

    await page.getByRole("button", { name: "Flashcard settings" }).click();
    const secondarySelector = page.getByRole("radiogroup", {
      name: "Position mode variant",
    });
    await secondarySelector.getByText("Number").click();

    await page.getByRole("button", { name: "Flashcard settings" }).click();

    // Mantine hides the checkbox, so click the switch track.
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();
    const themeSwitchInput = page.locator("input[type='checkbox']").first();
    const isLight = await themeSwitchInput.isChecked();
    if (isLight) {
      await themeSwitchTrack.click();
      await expect(themeSwitchInput).not.toBeChecked();
    }

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("redford");

    await page.locator("a:has-text('Flashcard')").first().click();

    const mode = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-flashcard-option")
    );
    expect(mode).toBe('"numberonly"');

    // The color scheme is stored as a plain string, not JSON.
    const scheme = await page.evaluate(
      (key) => localStorage.getItem(key),
      COLOR_SCHEME_LSK
    );
    expect(scheme).toBe("dark");
  });

  test("should handle localStorage across different browser tabs", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("particle");

    const page2 = await context.newPage();

    await page2.goto("/");
    await page2.waitForLoadState("networkidle");

    await expect(
      page2.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("particle");

    await page2.close();
  });

  test("should not save a running session back after another tab resets everything", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await page.evaluate(
      (key) => localStorage.setItem(key, '"mnemonica"'),
      SELECTED_STACK_LSK
    );
    await page.goto("/flashcard/");
    const reveal = page.getByRole("button", { name: "Reveal answer" });
    for (let i = 0; i < 4; i += 1) {
      await expect(reveal).toBeVisible();
      await reveal.click();
    }

    const page2 = await context.newPage();
    await page2.goto("/");
    await page2.getByRole("button", { name: "Reset app" }).click();
    await Promise.all([
      page2.waitForEvent("load"),
      page2.getByRole("button", { name: "Reset everything" }).click(),
    ]);

    await expect(reveal).toHaveCount(0);
    const history = await page.evaluate(
      (key) => localStorage.getItem(key),
      SESSION_HISTORY_LSK
    );
    expect(history).toBeNull();
    await page2.close();
  });

  test("should clear localStorage when explicitly cleared", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("memorandum");

    const savedStack = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack")
    );
    expect(savedStack).toBe('"memorandum"');

    await page.evaluate(() => {
      localStorage.clear();
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("");

    const clearedStack = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack")
    );
    expect(clearedStack).toBeNull();
  });

  // Single-value keys reset on write. useStackLimits differs: it locks writes
  // on a corrupt blob to preserve the other stacks' ranges.
  test("should let the user recover from a corrupt single-value blob via normal interaction", async ({
    page,
  }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    // Plant a JSON-valid blob that fails the StackKey type guard.
    await page.evaluate(() => {
      localStorage.setItem(
        "memdeck-app-stack",
        JSON.stringify("not-a-real-stack")
      );
    });

    await page.reload();
    await page.waitForLoadState("networkidle");

    const stackPicker = page.locator("[data-testid='stack-picker']").first();
    await expect(stackPicker).toHaveValue("");

    // The corrupt blob stays on disk until the user writes: mount never clears it.
    const beforePick = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack")
    );
    expect(beforePick).toBe(JSON.stringify("not-a-real-stack"));

    await stackPicker.selectOption("aronson");

    await expect(stackPicker).toHaveValue("aronson");

    const onDisk = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack")
    );
    expect(onDisk).toBe(JSON.stringify("aronson"));
  });

  test("should not lose settings during rapid navigation", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("a:has-text('Flashcard')").first().click();

    await page.locator("a:has-text('Home')").first().click();

    await page.locator("a:has-text('Resources')").first().click();

    await page.locator("a:has-text('Home')").first().click();

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("mnemonica");
  });
});
