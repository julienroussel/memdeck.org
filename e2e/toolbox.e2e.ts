import { expect } from "@playwright/test";
import { test } from "./fixtures/test-setup";

const TOOLBOX_URL_PATTERN = /\/toolbox\/?$/u;
const HOME_URL_PATTERN = /\/$/u;
const SEARCH_INPUT_PATTERN = /search/iu;

test.describe("Toolbox Page", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("a:has-text('Toolbox')").first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Toolbox" })
    ).toBeVisible();
  });

  test("should load toolbox page and render correctly after selecting a stack", async ({
    page,
  }) => {
    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);

    await expect(
      page.getByRole("heading", { level: 1, name: "Toolbox" })
    ).toBeVisible();

    await expect(page.locator("text=Stack Lookup")).toBeVisible();
  });

  test("should require a stack to be selected (RequireStack guard)", async ({
    page,
  }) => {
    await page.evaluate(() => {
      localStorage.removeItem("memdeck-app-stack");
    });

    await page.goto("/toolbox");
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);
    await expect(
      page.getByText("Pick a stack on the homepage to get started.")
    ).toBeVisible();
  });

  test("should render toolbox page for all available stack options", async ({
    page,
  }) => {
    // Eight stacks × full nav round-trip pushes past the default 30s timeout.
    test.slow();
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

    for (const stack of stacks) {
      await page.goto("/");
      await page.waitForLoadState("networkidle");

      await page
        .locator("[data-testid='stack-picker']")
        .first()
        .selectOption(stack);

      await page.locator("a:has-text('Toolbox')").first().click();

      await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);
      await expect(
        page.getByRole("heading", { level: 1, name: "Toolbox" })
      ).toBeVisible();

      const stackKey = await page.evaluate((): unknown => {
        const value = localStorage.getItem("memdeck-app-stack");
        return value ? JSON.parse(value) : null;
      });
      expect(stackKey).toBe(stack);
    }
  });

  test("should persist toolbox page access with selected stack in localStorage", async ({
    page,
  }) => {
    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);

    const stackKey = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-stack");
      return value ? JSON.parse(value) : null;
    });

    expect(stackKey).toBe("mnemonica");

    await page.reload();
    await page.waitForLoadState("networkidle");

    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);
    await expect(
      page.getByRole("heading", { level: 1, name: "Toolbox" })
    ).toBeVisible();
  });

  test("should filter stack lookup results when searching", async ({
    page,
  }) => {
    await page.goto("/toolbox");

    await page.locator("text=Stack Lookup").click();

    const lookupTable = page.locator(".mantine-Accordion-item", {
      hasText: "Stack Lookup",
    });

    await expect(lookupTable.locator("table tbody tr")).toHaveCount(52);

    await page.getByRole("textbox", { name: SEARCH_INPUT_PATTERN }).fill("ace");
    await expect(lookupTable.locator("table tbody tr")).toHaveCount(4);

    await page.getByRole("textbox", { name: SEARCH_INPUT_PATTERN }).fill("zzz");
    await expect(
      page.getByRole("paragraph").filter({ hasText: "No matching cards" })
    ).toBeVisible();
  });

  test("should open Card Spelling accordion and render all 52 rows", async ({
    page,
  }) => {
    await page.locator("text=Card Spelling").click();

    const spellingSection = page.locator(".mantine-Accordion-item", {
      hasText: "Card Spelling",
    });

    // :visible skips each card's hidden detail row.
    await expect(spellingSection.locator("table tbody tr:visible")).toHaveCount(
      52
    );
  });

  test("should filter Card Spelling results when searching", async ({
    page,
  }) => {
    await page.locator("text=Card Spelling").click();

    const spellingSection = page.locator(".mantine-Accordion-item", {
      hasText: "Card Spelling",
    });

    await expect(spellingSection.locator("table tbody tr:visible")).toHaveCount(
      52
    );

    await spellingSection
      .getByRole("textbox", { name: SEARCH_INPUT_PATTERN })
      .fill("ace");
    await expect(spellingSection.locator("table tbody tr:visible")).toHaveCount(
      4
    );

    await spellingSection
      .getByRole("textbox", { name: SEARCH_INPUT_PATTERN })
      .fill("zzz");
    await expect(
      spellingSection
        .getByRole("paragraph")
        .filter({ hasText: "No matching cards" })
    ).toBeVisible();
  });

  test("should expand a Card Spelling row to show spelling detail table", async ({
    page,
  }) => {
    await page.locator("text=Card Spelling").click();

    const spellingSection = page.locator(".mantine-Accordion-item", {
      hasText: "Card Spelling",
    });

    await spellingSection.locator("table tbody tr:visible").first().click();

    // Mnemonica's first card is the Four of Clubs.
    await expect(
      spellingSection.getByText("Spelling breakdown: Four of Clubs")
    ).toBeVisible();

    const detailPanel = spellingSection.locator("#spelling-detail-1");
    await expect(
      detailPanel.locator("th", { hasText: "Letter" })
    ).toBeVisible();
    await expect(
      detailPanel.locator("th", { hasText: "Card dealt" })
    ).toBeVisible();

    await expect(detailPanel.locator("tbody tr").first()).toBeVisible();
  });

  test("should handle browser back/forward navigation correctly", async ({
    page,
  }) => {
    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);

    // A full navigation creates a reliable history entry.
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(HOME_URL_PATTERN);

    await page.goBack();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(TOOLBOX_URL_PATTERN);

    await expect(
      page.getByRole("heading", { level: 1, name: "Toolbox" })
    ).toBeVisible();

    await page.goForward();
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(HOME_URL_PATTERN);
  });
});
