import { expect } from "@playwright/test";
import { COLOR_SCHEME_LSK } from "../src/constants";
import { test } from "./fixtures/test-setup";

declare global {
  interface Window {
    __failColorSchemeWrites?: boolean;
  }
}

test.describe("Theme & Color Scheme", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
  });

  test("should display theme toggle switch in header", async ({ page }) => {
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();
    await expect(themeSwitchTrack).toBeVisible();
  });

  test("should have light theme as default", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();

    // Checked means light.
    await expect(themeSwitch).toBeChecked();
  });

  test("should toggle between light and dark theme", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    const initialChecked = await themeSwitch.isChecked();

    // Mantine hides the checkbox, so click the visible track.
    await themeSwitchTrack.click();
    await expect(themeSwitch).toBeChecked({ checked: !initialChecked });

    const newChecked = await themeSwitch.isChecked();
    expect(newChecked).not.toBe(initialChecked);
  });

  test("should persist theme selection in localStorage", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    await themeSwitchTrack.click();
    await expect(themeSwitch).not.toBeChecked();

    const colorScheme = await page.evaluate(
      (key) => localStorage.getItem(key),
      COLOR_SCHEME_LSK
    );

    expect(colorScheme).toBe("dark");
  });

  test("should restore theme selection on page reload", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    const initialChecked = await themeSwitch.isChecked();
    if (initialChecked) {
      await themeSwitchTrack.click();
      await expect(themeSwitch).not.toBeChecked();
    }

    await page.reload();
    await page.waitForLoadState("networkidle");

    const reloadedSwitch = page.locator("input[type='checkbox']").first();
    await expect(reloadedSwitch).toBeChecked({ checked: !initialChecked });
  });

  test("should apply dark theme styles when theme is switched", async ({
    page,
  }) => {
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    const body = page.locator("body");
    const initialBg = await body.evaluate(
      (el) => window.getComputedStyle(el).backgroundColor
    );

    await themeSwitchTrack.click();

    // Retried: the background changes through a CSS transition.
    await expect(async () => {
      const newBg = await body.evaluate(
        (el) => window.getComputedStyle(el).backgroundColor
      );
      expect(newBg).not.toBe(initialBg);
    }).toPass();
  });

  test("should maintain theme across page navigation", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    const initialChecked = await themeSwitch.isChecked();
    if (initialChecked) {
      await themeSwitchTrack.click();
      await expect(themeSwitch).not.toBeChecked();
    }

    await page.locator("a:has-text('Resources')").first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Memorized Deck Resources" })
    ).toBeVisible();

    const resourcesPageSwitch = page.locator("input[type='checkbox']").first();
    await expect(resourcesPageSwitch).toBeChecked({ checked: !initialChecked });

    await page.locator("a:has-text('Home')").first().click();
    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();

    const homeSwitch = page.locator("input[type='checkbox']").first();
    await expect(homeSwitch).toBeChecked({ checked: !initialChecked });
  });

  test("should toggle theme from any page", async ({ page }) => {
    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("a:has-text('Flashcard')").first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Flashcard" })
    ).toBeVisible();

    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();
    const initialChecked = await themeSwitch.isChecked();

    await themeSwitchTrack.click();
    await expect(themeSwitch).toBeChecked({ checked: !initialChecked });

    const newChecked = await themeSwitch.isChecked();
    expect(newChecked).not.toBe(initialChecked);

    await page.locator("a:has-text('Resources')").first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Memorized Deck Resources" })
    ).toBeVisible();

    const resourcesSwitch = page.locator("input[type='checkbox']").first();
    await expect(resourcesSwitch).toBeChecked({ checked: newChecked });
  });

  test("should have proper contrast in both themes", async ({ page }) => {
    const themeSwitch = page.locator("input[type='checkbox']").first();
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();

    const isLight = await themeSwitch.isChecked();
    if (!isLight) {
      await themeSwitchTrack.click();
      await expect(themeSwitch).toBeChecked();
    }

    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();

    await themeSwitchTrack.click();
    await expect(themeSwitch).not.toBeChecked();

    await expect(
      page.getByRole("heading", { name: "Master your memorized deck" })
    ).toBeVisible();
  });
});

// Not nested, so the parent's goto("/") beforeEach does not run: the setItem
// shim must be installed via addInitScript before any app code runs.
test.describe("Theme & Color Scheme — write failure", () => {
  test("should surface the localDbWriteFailed toast when the color-scheme write throws", async ({
    page,
  }) => {
    await page.addInitScript((key) => {
      // Seeded so the final "light" proves the failed write did not land;
      // unseeded, getItem returns null whether or not the shim threw.
      window.localStorage.setItem(key, "light");
      const originalSetItem = window.localStorage.setItem.bind(
        window.localStorage
      );
      window.localStorage.setItem = function patchedSetItem(
        k: string,
        v: string
      ) {
        if (k === key && window.__failColorSchemeWrites === true) {
          throw new DOMException("Quota exceeded", "QuotaExceededError");
        }
        originalSetItem(k, v);
      };
    }, COLOR_SCHEME_LSK);

    await page.goto("/");
    // The switch rendering proves React has committed; networkidle resolves
    // before Mantine mounts and could let the shim arm during render.
    const themeSwitchTrack = page.locator(".mantine-Switch-track").first();
    await expect(themeSwitchTrack).toBeVisible();

    // Armed after mount, so only the click below can trip the toast.
    await page.evaluate(() => {
      window.__failColorSchemeWrites = true;
    });

    await themeSwitchTrack.click();

    // Match the message, not the "Couldn't save" title, which the
    // sessionSaveFailed toast shares.
    const notification = page
      .getByRole("alert")
      .filter({ hasText: "recent changes won't persist" });
    await expect(notification).toBeVisible({ timeout: 2000 });

    const stored = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      COLOR_SCHEME_LSK
    );
    expect(stored).toBe("light");
  });
});
