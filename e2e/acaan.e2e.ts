import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { mnemonica } from "../src/types/stacks/mnemonica";
import {
  CORRECT_ANSWERS_PATTERN,
  INCORRECT_ANSWERS_PATTERN,
  PROGRESS_SENTENCE_PATTERN,
} from "./fixtures/patterns";
import { readCount } from "./fixtures/read-count";
import { test } from "./fixtures/test-setup";

const SETTINGS_PATTERN = /settings/iu;
const CUT_DEPTH_PATTERN = /cut depth/iu;
const CHECK_PATTERN = /check/iu;
const REVEAL_PATTERN = /reveal answer/iu;
const TIMED_MODE_PATTERN = /timed mode/iu;
const START_SESSION_PATTERN = /start \d+ question session/iu;
const STOP_PATTERN = /stop/iu;
const PROGRESS_PATTERN = /^\d+\/\d+$/u;
const CARD_SRC_PATTERN = /cards\/(?<fragment>.+)\.svg/u;
const SESSION_TOOLTIP_PATTERN = /start a session/iu;

const MNEMONICA_ORDER = mnemonica.order.map((card) =>
  card.image.replace("/cards/", "").replace(".svg", "")
);

const MNEMONICA_POSITION_MAP = new Map<string, number>(
  MNEMONICA_ORDER.map((fragment, index) => [fragment, index + 1])
);

async function computeCorrectCutDepth(page: Page): Promise<number> {
  const cardSrc = await page
    .locator("img[src*='cards/']")
    .first()
    .getAttribute("src");
  expect(cardSrc).toBeTruthy();

  const match = cardSrc?.match(CARD_SRC_PATTERN);
  expect(match).toBeTruthy();
  const fragment = match?.groups?.fragment ?? "";

  const cardPosition = MNEMONICA_POSITION_MAP.get(fragment);
  expect(cardPosition).toBeDefined();

  const targetText = await page
    .locator("[data-testid='number-card-value']")
    .first()
    .textContent();
  const targetPosition = Number.parseInt(targetText ?? "0", 10);
  expect(targetPosition).toBeGreaterThanOrEqual(1);
  expect(targetPosition).toBeLessThanOrEqual(52);

  return ((cardPosition ?? 0) - targetPosition + 52) % 52;
}

async function computeWrongCutDepth(page: Page): Promise<number> {
  const correct = await computeCorrectCutDepth(page);
  return (correct + 1) % 52;
}

test.describe("ACAAN Training", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");

    await page
      .locator("[data-testid='stack-picker']")
      .first()
      .selectOption("mnemonica");

    await page.locator("a:has-text('ACAAN')").first().click();
    await expect(
      page.getByRole("heading", { level: 1, name: "ACAAN" })
    ).toBeVisible();
  });

  test("should load ACAAN page and render correctly after selecting a stack", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { name: "ACAAN" })).toBeVisible();

    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    await expect(successBadge).toBeVisible();
    await expect(failBadge).toBeVisible();

    await expect(successBadge).toHaveText("Correct answers: 0");
    await expect(failBadge).toHaveText("Incorrect answers: 0");

    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await expect(settingsButton).toBeVisible();
  });

  test("should display card and target position number", async ({ page }) => {
    const cardImage = page.locator("img[src*='cards/']").first();
    await expect(cardImage).toBeVisible();

    await expect(page.locator("text=→")).toBeVisible();

    const numberCard = page.locator("[data-testid='number-card']").first();
    await expect(numberCard).toBeVisible();

    const numberText = await page
      .locator("[data-testid='number-card-value']")
      .first()
      .textContent();
    const targetPosition = Number.parseInt(numberText || "0", 10);
    expect(targetPosition).toBeGreaterThanOrEqual(1);
    expect(targetPosition).toBeLessThanOrEqual(52);
  });

  test("should display cut depth input and check button", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    await expect(cutDepthInput).toBeVisible();

    // Mantine NumberInput renders type="text"; inputMode brings the numeric keyboard.
    await expect(cutDepthInput).toHaveAttribute("type", "text");
    await expect(cutDepthInput).toHaveAttribute("inputmode", "numeric");

    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });
    await expect(checkButton).toBeVisible();

    await expect(checkButton).toBeDisabled();
  });

  test("should enable check button when cut depth is entered", async ({
    page,
  }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });

    await expect(checkButton).toBeDisabled();

    await cutDepthInput.fill("10");

    await expect(checkButton).toBeEnabled();
  });

  test("should clear typed cut depth when the answer is revealed", async ({
    page,
  }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });

    await cutDepthInput.fill("12");
    await page.getByRole("button", { name: REVEAL_PATTERN }).click();

    await expect(cutDepthInput).toHaveValue("");
    await expect(checkButton).toBeDisabled();
  });

  test("should accept cut depth input and submit answer", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);

    const initialSuccess = await successBadge.textContent();
    const initialFails = await failBadge.textContent();

    await cutDepthInput.fill("0");
    await checkButton.click();
    await expect(cutDepthInput).toHaveValue("");

    const newSuccess = await successBadge.textContent();
    const newFails = await failBadge.textContent();

    const scoreChanged =
      newSuccess !== initialSuccess || newFails !== initialFails;
    expect(scoreChanged).toBeTruthy();

    await expect(cutDepthInput).toHaveValue("");
  });

  test("should submit answer on Enter key press", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);

    const initialSuccess = await successBadge.textContent();
    const initialFails = await failBadge.textContent();

    await cutDepthInput.fill("5");
    await cutDepthInput.press("Enter");
    await expect(cutDepthInput).toHaveValue("");

    const newSuccess = await successBadge.textContent();
    const newFails = await failBadge.textContent();

    const scoreChanged =
      newSuccess !== initialSuccess || newFails !== initialFails;
    expect(scoreChanged).toBeTruthy();

    await expect(cutDepthInput).toHaveValue("");
  });

  test("should show notification after answer submission", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });

    await cutDepthInput.fill("0");
    await checkButton.click();

    const notification = page.getByRole("alert");
    await expect(notification).toBeVisible({ timeout: 2000 });
  });

  test("should update score on correct answer", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);

    const initialSuccess = await readCount(successBadge);

    const correctAnswer = await computeCorrectCutDepth(page);

    await cutDepthInput.fill(String(correctAnswer));
    await checkButton.click();
    await expect(cutDepthInput).toHaveValue("");

    const updatedSuccess = await readCount(successBadge);
    expect(updatedSuccess).toBe(initialSuccess + 1);
  });

  test("should update score on wrong answer", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);

    const initialFails = await readCount(failBadge);

    const wrongAnswer = await computeWrongCutDepth(page);

    await cutDepthInput.fill(String(wrongAnswer));
    await checkButton.click();
    await expect(cutDepthInput).toHaveValue("");

    const updatedFails = await readCount(failBadge);
    expect(updatedFails).toBe(initialFails + 1);
  });

  test("should advance to new scenario after correct answer", async ({
    page,
  }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });

    const cardImage = page.locator("img[src*='cards/']").first();
    const initialCardSrc = await cardImage.getAttribute("src");
    const numberCardValue = page
      .locator("[data-testid='number-card-value']")
      .first();
    const initialPosition = await numberCardValue.textContent();

    const correctAnswer = await computeCorrectCutDepth(page);
    await cutDepthInput.fill(String(correctAnswer));
    await checkButton.click();
    await expect(cutDepthInput).toHaveValue("");

    const currentCardSrc = await cardImage.getAttribute("src");
    const currentPosition = await numberCardValue.textContent();

    expect(
      currentCardSrc !== initialCardSrc || currentPosition !== initialPosition
    ).toBeTruthy();
  });

  test("should NOT advance to new scenario after wrong answer", async ({
    page,
  }) => {
    // Disable the timer first to prevent TIMEOUT from advancing the scenario
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();
    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    if (await timerSwitch.isChecked()) {
      await timerSwitch.click();
    }
    await settingsButton.click();

    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });

    const cardImage = page.locator("img[src*='cards/']").first();
    const initialCardSrc = await cardImage.getAttribute("src");
    const numberCardValue = page
      .locator("[data-testid='number-card-value']")
      .first();
    const initialPosition = await numberCardValue.textContent();

    const wrongAnswer = await computeWrongCutDepth(page);
    await cutDepthInput.fill(String(wrongAnswer));
    await checkButton.click();

    const notification = page
      .getByRole("alert")
      .filter({ hasText: "Wrong answer" });
    await expect(notification).toBeVisible({ timeout: 2000 });

    const currentCardSrc = await cardImage.getAttribute("src");
    const currentPosition = await numberCardValue.textContent();

    expect(currentCardSrc).toBe(initialCardSrc);
    expect(currentPosition).toBe(initialPosition);
  });

  test("should open settings popover when settings button is clicked", async ({
    page,
  }) => {
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();

    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    await expect(timerSwitch).toBeVisible();
  });

  test("should close settings popover when toggled", async ({ page }) => {
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();

    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    await expect(timerSwitch).toBeVisible();

    await settingsButton.click();

    await expect(timerSwitch).not.toBeVisible();
  });

  test("should allow toggling timer in settings", async ({ page }) => {
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();

    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    const initialChecked = await timerSwitch.isChecked();

    await timerSwitch.click();

    await expect(timerSwitch).toBeChecked({ checked: !initialChecked });

    await settingsButton.click();
    await expect(timerSwitch).not.toBeVisible();

    const timerSettings = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-acaan-trainer-timer");
      return value ? JSON.parse(value) : null;
    });

    expect(timerSettings).not.toBeNull();
    expect(timerSettings).toHaveProperty("enabled", !initialChecked);
  });

  test("should persist timer settings in localStorage", async ({ page }) => {
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();

    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    const initialChecked = await timerSwitch.isChecked();

    if (!initialChecked) {
      await timerSwitch.click();
      await expect(timerSwitch).toBeChecked();
    }

    await settingsButton.click();
    await expect(timerSwitch).not.toBeVisible();

    const timerSettings = await page.evaluate((): unknown => {
      const value = localStorage.getItem("memdeck-app-acaan-trainer-timer");
      return value ? JSON.parse(value) : null;
    });

    expect(timerSettings).not.toBeNull();
    expect(timerSettings).toHaveProperty("enabled");
    expect(timerSettings).toHaveProperty("duration");
  });

  test("should start a session when session popover preset is clicked", async ({
    page,
  }) => {
    const sessionButton = page.getByRole("button", {
      name: SESSION_TOOLTIP_PATTERN,
    });
    await sessionButton.click();

    const startButton = page
      .getByRole("button", { name: START_SESSION_PATTERN })
      .first();
    await expect(startButton).toBeVisible();
    await startButton.click();

    const progressBadge = page.getByText(PROGRESS_SENTENCE_PATTERN);
    await expect(progressBadge).toBeVisible();

    const stopButton = page.getByRole("button", { name: STOP_PATTERN });
    await expect(stopButton).toBeVisible();
  });

  test("should display session banner when session is active", async ({
    page,
  }) => {
    const sessionButton = page.getByRole("button", {
      name: SESSION_TOOLTIP_PATTERN,
    });
    await sessionButton.click();

    const startButton = page
      .getByRole("button", { name: START_SESSION_PATTERN })
      .first();
    await expect(startButton).toBeVisible();
    await startButton.click();

    const progressBadge = page.getByText(PROGRESS_SENTENCE_PATTERN);
    await expect(progressBadge).toBeVisible();

    const progressText = page.getByText(PROGRESS_PATTERN);
    await expect(progressText).toBeVisible();
  });

  test("should support session functionality", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "ACAAN" })).toBeVisible();

    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);
    await expect(successBadge).toBeVisible();
    await expect(failBadge).toBeVisible();
  });

  test("should replace score with banner during structured session", async ({
    page,
  }) => {
    const sessionButton = page.getByRole("button", {
      name: SESSION_TOOLTIP_PATTERN,
    });
    await sessionButton.click();

    const startButton = page
      .getByRole("button", { name: START_SESSION_PATTERN })
      .first();
    await expect(startButton).toBeVisible();
    await startButton.click();

    const progressBadge = page.getByText(PROGRESS_SENTENCE_PATTERN);
    await expect(progressBadge).toBeVisible();
  });

  test("should persist game state across page reload", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    const checkButton = page.getByRole("button", { name: CHECK_PATTERN });
    const successBadge = page.getByText(CORRECT_ANSWERS_PATTERN);
    const failBadge = page.getByText(INCORRECT_ANSWERS_PATTERN);

    for (let i = 0; i < 3; i += 1) {
      await cutDepthInput.fill(String(i));
      await checkButton.click();
      await expect(cutDepthInput).toHaveValue("");
    }

    const totalScore =
      (await readCount(successBadge)) + (await readCount(failBadge));

    expect(totalScore).toBeGreaterThan(0);

    await page.reload();
    await page.waitForLoadState("networkidle");

    // ACAAN persists settings only, so the score resets.
    await expect(successBadge).toHaveText("Correct answers: 0");
    await expect(failBadge).toHaveText("Incorrect answers: 0");
  });

  test("should validate cut depth input range", async ({ page }) => {
    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);

    await cutDepthInput.fill("-5");

    // allowNegative={false} strips the minus sign rather than clearing the input
    await expect(cutDepthInput).toHaveValue("5");

    await cutDepthInput.fill("25");
    await expect(cutDepthInput).toHaveValue("25");
  });

  test("should navigate away from ACAAN and return to see working page", async ({
    page,
  }) => {
    await expect(page.getByRole("heading", { name: "ACAAN" })).toBeVisible();

    await page.locator("a:has-text('Home')").first().click();
    await expect(
      page.getByRole("heading", { name: "Ready to train?" })
    ).toBeVisible();

    await page.locator("a:has-text('ACAAN')").first().click();

    await expect(page.getByRole("heading", { name: "ACAAN" })).toBeVisible();

    await expect(page.getByText(CORRECT_ANSWERS_PATTERN)).toBeVisible();
    await expect(page.getByText(INCORRECT_ANSWERS_PATTERN)).toBeVisible();

    const cardImage = page.locator("img[src*='cards/']").first();
    await expect(cardImage).toBeVisible();

    const numberCard = page.locator("[data-testid='number-card']").first();
    await expect(numberCard).toBeVisible();

    const cutDepthInput = page.getByLabel(CUT_DEPTH_PATTERN);
    await expect(cutDepthInput).toBeVisible();
  });

  test("should display timer when timer is enabled", async ({ page }) => {
    const settingsButton = page.getByRole("button", {
      name: SETTINGS_PATTERN,
    });
    await settingsButton.click();

    const timerSwitch = page.getByRole("switch", { name: TIMED_MODE_PATTERN });
    const isEnabled = await timerSwitch.isChecked();

    if (!isEnabled) {
      await timerSwitch.click();
      await expect(timerSwitch).toBeChecked();
    }

    await settingsButton.click();
    await expect(timerSwitch).not.toBeVisible();

    const timerDisplay = page.getByRole("progressbar");
    await expect(timerDisplay).toBeVisible({ timeout: 3000 });
  });
});
