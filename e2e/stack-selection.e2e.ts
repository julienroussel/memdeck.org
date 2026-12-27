import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

test.describe("Stack Selection", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("should display stack picker on initial load when no stack is selected", async ({
    page,
  }) => {
    const select = page.locator("[data-testid='stack-picker']").first();
    await expect(select).toBeVisible();

    await expect(select).toHaveValue("");
  });

  test("should display all available stacks in dropdown", async ({ page }) => {
    const select = page.locator("[data-testid='stack-picker']").first();
    const availableStacks = [
      "Tamariz", // mnemonica
      "Aronson",
      "Memorandum",
      "Redford Stack",
      "Particle System",
      "Elephant",
      "Infinity",
      "Intuitiva Santi",
    ];

    // Options in a closed select are not "visible", so count them instead.
    for (const stack of availableStacks) {
      const option = select.locator(`option:has-text("${stack}")`);
      await expect(option).toHaveCount(1);
    }
  });

  test("should select a stack from dropdown", async ({ page }) => {
    const select = page.locator("[data-testid='stack-picker']").first();

    await select.selectOption("mnemonica");

    await expect(select).toHaveValue("mnemonica");
  });

  test("should persist stack selection in localStorage", async ({ page }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    const stackKey = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-stack");
      return value ? JSON.parse(value) : null;
    });

    expect(stackKey).toBe("aronson");
  });

  test("should display stack name on home page when stack is selected", async ({
    page,
  }) => {
    // Mnemonica's display name is "Tamariz".
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await expect(
      page.getByRole("main").getByText("Your selected stack is")
    ).toBeVisible();
    await expect(page.getByRole("main").getByText("Tamariz")).toBeVisible();
  });

  test("should display quick-start buttons when stack is selected", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await expect(page.getByRole("main").getByText("Tamariz")).toBeVisible();
    await expect(page.getByRole("main").getByText("Quick Start")).toBeVisible();
  });

  test("should switch between different stacks", async ({ page }) => {
    const select = page.locator("[data-testid='stack-picker']").first();
    await select.selectOption("mnemonica");

    await expect(select).toHaveValue("mnemonica");

    await select.selectOption("aronson");

    await expect(select).toHaveValue("aronson");

    // Scoped to main so the picker's <option> does not match.
    await expect(page.getByRole("main").getByText("Aronson")).toBeVisible();
  });

  test("should maintain stack selection across page navigation", async ({
    page,
  }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("redford");

    await page.locator("#main-nav a:has-text('Resources')").click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Memorized Deck Resources" })
    ).toBeVisible();

    await page.locator("#main-nav a:has-text('Home')").click();
    await expect(
      page.getByRole("heading", { name: "Ready to train?" })
    ).toBeVisible();

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("redford");
  });

  test("should restore stack selection on page reload", async ({ page }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("particle");

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(
      page.locator("[data-testid='stack-picker']").first()
    ).toHaveValue("particle");

    // Scoped to main so the picker's <option> does not match.
    await expect(
      page.getByRole("main").getByText("Particle System")
    ).toBeVisible();
  });
});
