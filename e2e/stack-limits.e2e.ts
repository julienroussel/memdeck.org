import { expect } from "@playwright/test";
import type { eventBus } from "../src/services/event-bus";
import { test } from "./fixtures/test-setup";

declare global {
  interface Window {
    __capturedStackLimitsChanges?: Array<{
      start: number;
      end: number;
      rangeSize: number;
      stackName: string;
    }>;
    __memdeckEventBus?: typeof eventBus;
  }
}

const STACK_RANGE_BADGE_PATTERN = /Stack range/u;

test.describe("Stack Limits", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");
  });

  test("should display stack range badge in navbar after selecting a stack", async ({
    page,
  }) => {
    const badge = page.getByRole("button", {
      name: "Stack range: 52 cards. Tap to adjust.",
    });
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("52 cards");
  });

  test("should open modal with stack limits control when badge is clicked", async ({
    page,
  }) => {
    await page
      .getByRole("button", {
        name: "Stack range: 52 cards. Tap to adjust.",
      })
      .click();

    const limitsControl = page.locator("[data-testid='stack-limits-control']");
    await expect(limitsControl).toBeVisible();

    await expect(
      limitsControl.getByRole("button", {
        name: "Set range to first 13 cards",
      })
    ).toBeVisible();
    await expect(
      limitsControl.getByRole("button", {
        name: "Set range to first 26 cards",
      })
    ).toBeVisible();
    await expect(
      limitsControl.getByRole("button", {
        name: "Set range to first 39 cards",
      })
    ).toBeVisible();
    await expect(
      limitsControl.getByRole("button", {
        name: "Set range to first 52 cards",
      })
    ).toBeVisible();
  });

  test("should update badge when a preset is clicked", async ({ page }) => {
    await page
      .getByRole("button", {
        name: "Stack range: 52 cards. Tap to adjust.",
      })
      .click();

    const limitsControl = page.locator("[data-testid='stack-limits-control']");

    await limitsControl
      .getByRole("button", { name: "Set range to first 13 cards" })
      .click();

    await expect(
      limitsControl.getByText("Positions 1–13 (13 cards)")
    ).toBeVisible();

    await page.keyboard.press("Escape");

    const badge = page.getByRole("button", {
      name: "Stack range: positions 1 to 13. Tap to adjust.",
    });
    await expect(badge).toContainText("1–13");
  });

  test("should persist range across page reload", async ({ page }) => {
    await page
      .getByRole("button", {
        name: "Stack range: 52 cards. Tap to adjust.",
      })
      .click();
    const limitsControl = page.locator("[data-testid='stack-limits-control']");
    await limitsControl
      .getByRole("button", { name: "Set range to first 26 cards" })
      .click();
    await page.keyboard.press("Escape");

    await page.reload();
    await page.waitForLoadState("networkidle");

    const badge = page.getByRole("button", {
      name: "Stack range: positions 1 to 26. Tap to adjust.",
    });
    await expect(badge).toContainText("1–26");
  });

  test("should maintain per-stack limits independently", async ({ page }) => {
    await page
      .getByRole("button", {
        name: "Stack range: 52 cards. Tap to adjust.",
      })
      .click();
    const limitsControl = page.locator("[data-testid='stack-limits-control']");
    await limitsControl
      .getByRole("button", { name: "Set range to first 13 cards" })
      .click();
    await page.keyboard.press("Escape");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("aronson");

    const badge = page.getByRole("button", {
      name: "Stack range: 52 cards. Tap to adjust.",
    });
    await expect(badge).toContainText("52 cards");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    const mnemonicaBadge = page.getByRole("button", {
      name: "Stack range: positions 1 to 13. Tap to adjust.",
    });
    await expect(mnemonicaBadge).toContainText("1–13");
  });

  test("should preserve a corrupt stack-limits blob across mount (issue #639)", async ({
    page,
  }) => {
    const corrupt = JSON.stringify("garbage-not-a-record");

    await page.evaluate((value) => {
      localStorage.setItem("memdeck-app-stack-limits", value);
    }, corrupt);

    await page.reload();
    await page.waitForLoadState("networkidle");

    // The badge mounts useStackLimits, so once it shows, the mount has run.
    const badge = page.getByRole("button", {
      name: STACK_RANGE_BADGE_PATTERN,
    });
    await expect(badge).toBeVisible();

    const onDisk = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack-limits")
    );
    expect(onDisk).toBe(corrupt);
  });
});

// No shared beforeEach: the first test plants the blob before useStackLimits
// mounts, and `?memdeck-e2e=1` exposes `window.__memdeckEventBus` (gated in src/main.tsx).
test.describe("Stack Limits — emit and corrupt-lock", () => {
  test("should refuse to overwrite a corrupt stack-limits blob when a preset is clicked", async ({
    page,
  }) => {
    const corrupt = JSON.stringify("garbage-not-a-record");

    await page.addInitScript((value) => {
      localStorage.setItem("memdeck-app-stack-limits", value);
    }, corrupt);

    await page.goto("/?memdeck-e2e=1");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.waitForFunction(() => window.__memdeckEventBus !== undefined);
    await page.evaluate(() => {
      const bus = window.__memdeckEventBus;
      if (!bus) {
        throw new Error("__memdeckEventBus not exposed");
      }
      window.__capturedStackLimitsChanges = [];
      bus.subscribe.STACK_LIMITS_CHANGED((payload) => {
        window.__capturedStackLimitsChanges?.push(payload);
      });
    });

    await page
      .getByRole("button", { name: "Stack range: 52 cards. Tap to adjust." })
      .click();
    const limitsControl = page.locator("[data-testid='stack-limits-control']");
    await limitsControl
      .getByRole("button", { name: "Set range to first 13 cards" })
      .click();
    await page.keyboard.press("Escape");

    const onDisk = await page.evaluate(() =>
      localStorage.getItem("memdeck-app-stack-limits")
    );
    expect(onDisk).toBe(corrupt);

    // The badge is the settle signal before reading the captured emits, in
    // place of a timed wait.
    const badge = page.getByRole("button", {
      name: "Stack range: 52 cards. Tap to adjust.",
    });
    await expect(badge).toBeVisible();

    const captured = await page.evaluate(
      () => window.__capturedStackLimitsChanges
    );
    expect(captured).toEqual([]);
  });

  test("should emit STACK_LIMITS_CHANGED with the correct payload when a preset succeeds", async ({
    page,
  }) => {
    await page.goto("/?memdeck-e2e=1");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.waitForFunction(() => window.__memdeckEventBus !== undefined);
    await page.evaluate(() => {
      const bus = window.__memdeckEventBus;
      if (!bus) {
        throw new Error("__memdeckEventBus not exposed");
      }
      window.__capturedStackLimitsChanges = [];
      bus.subscribe.STACK_LIMITS_CHANGED((payload) => {
        window.__capturedStackLimitsChanges?.push(payload);
      });
    });

    await page
      .getByRole("button", { name: "Stack range: 52 cards. Tap to adjust." })
      .click();
    await page
      .locator("[data-testid='stack-limits-control']")
      .getByRole("button", { name: "Set range to first 13 cards" })
      .click();

    // The emit is synchronous today; the poll tolerates an async onSuccess.
    await expect
      .poll(() => page.evaluate(() => window.__capturedStackLimitsChanges))
      .toEqual([
        {
          end: 13,
          rangeSize: 13,
          stackName: "Tamariz",
          start: 1,
        },
      ]);
  });
});
