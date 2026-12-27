import { Grid } from "@mantine/core";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { render } from "../../test-utils";
import type { PlayingCard } from "../../types/playingcard";
import type { PlayingCardPosition } from "../../types/stacks";
import { createDeckPosition } from "../../types/stacks";
import { FourOfClubs, ThreeOfClubs } from "../../types/suits/clubs";
import { TwoOfHearts } from "../../types/suits/hearts";
import { AceOfSpades, FiveOfSpades } from "../../types/suits/spades";
import { FlashcardActiveRound } from "./flashcard-active-round";

const promptCard: PlayingCardPosition = {
  card: FourOfClubs,
  index: createDeckPosition(1),
};

const numberChoices: { type: "numbers"; data: number[] } = {
  data: [1, 2, 3, 4, 5],
  type: "numbers",
};

const cardChoices: { type: "cards"; data: PlayingCard[] } = {
  data: [TwoOfHearts, ThreeOfClubs, AceOfSpades, FiveOfSpades, FourOfClubs],
  type: "cards",
};

// Grid.Col needs a Mantine Grid ancestor.
const renderInGrid = (ui: ReactNode) => render(<Grid>{ui}</Grid>);

const TIMER_LABEL_12S = /12s$/u;

describe("FlashcardActiveRound", () => {
  it("renders numeric choices when not in neighbor mode and the card is shown", () => {
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={false}
        numberChoices={numberChoices}
        onSubmitAnswer={vi.fn()}
        resolvedDirection={null}
        shouldShowCard={true}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    expect(
      screen.getByRole("button", { name: "Select position 1" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Select position 5" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Three of Clubs" })
    ).not.toBeInTheDocument();
  });

  it("renders card choices in neighbor mode regardless of shouldShowCard", () => {
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={true}
        numberChoices={numberChoices}
        onSubmitAnswer={vi.fn()}
        resolvedDirection="before"
        shouldShowCard={true}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    expect(
      screen.getByRole("button", { name: "Three of Clubs" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Five of Spades" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Select position 1" })
    ).not.toBeInTheDocument();
  });

  it("renders card choices when shouldShowCard is false (index-only mode)", () => {
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={false}
        numberChoices={numberChoices}
        onSubmitAnswer={vi.fn()}
        resolvedDirection={null}
        shouldShowCard={false}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    expect(
      screen.getByRole("button", { name: "Three of Clubs" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Select position 1" })
    ).not.toBeInTheDocument();
  });

  it("renders the timer display when timerEnabled is true", () => {
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={false}
        numberChoices={numberChoices}
        onSubmitAnswer={vi.fn()}
        resolvedDirection={null}
        shouldShowCard={true}
        timeRemaining={12}
        timerDuration={30}
        timerEnabled={true}
      />
    );

    expect(
      screen.getByRole("progressbar", { name: TIMER_LABEL_12S })
    ).toBeInTheDocument();
  });

  it("does not render the timer display when timerEnabled is false", () => {
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={false}
        numberChoices={numberChoices}
        onSubmitAnswer={vi.fn()}
        resolvedDirection={null}
        shouldShowCard={true}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("calls onSubmitAnswer with the numeric value and index when a number choice is clicked", async () => {
    const onSubmitAnswer = vi.fn();
    const user = userEvent.setup();
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={false}
        numberChoices={numberChoices}
        onSubmitAnswer={onSubmitAnswer}
        resolvedDirection={null}
        shouldShowCard={true}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    await user.click(screen.getByRole("button", { name: "Select position 3" }));

    expect(onSubmitAnswer).toHaveBeenCalledWith(3, 2);
  });

  it("calls onSubmitAnswer with the PlayingCard and index when a card choice is clicked in neighbor mode", async () => {
    const onSubmitAnswer = vi.fn();
    const user = userEvent.setup();
    renderInGrid(
      <FlashcardActiveRound
        answerCard={promptCard}
        card={promptCard}
        cardChoices={cardChoices}
        isNeighborMode={true}
        numberChoices={numberChoices}
        onSubmitAnswer={onSubmitAnswer}
        resolvedDirection="after"
        shouldShowCard={true}
        timeRemaining={30}
        timerDuration={30}
        timerEnabled={false}
      />
    );

    await user.click(screen.getByRole("button", { name: "Ace of Spades" }));

    expect(onSubmitAnswer).toHaveBeenCalledWith(AceOfSpades, 2);
  });

  describe("live region after a wrong pick", () => {
    const getLiveRegion = (container: HTMLElement) => {
      const region = container.querySelector('[aria-live="polite"]');
      if (!region) {
        throw new Error("Expected a polite live region");
      }
      return region;
    };

    it("announces try-again without the answer for a wrong number", async () => {
      const user = userEvent.setup();
      const { container } = renderInGrid(
        <FlashcardActiveRound
          answerCard={promptCard}
          card={promptCard}
          cardChoices={cardChoices}
          isNeighborMode={false}
          numberChoices={numberChoices}
          onSubmitAnswer={vi.fn()}
          resolvedDirection={null}
          shouldShowCard={true}
          timeRemaining={30}
          timerDuration={30}
          timerEnabled={false}
        />
      );

      await user.click(
        screen.getByRole("button", { name: "Select position 3" })
      );

      const text = getLiveRegion(container).textContent ?? "";
      expect(text).toContain("Wrong answer. Try again!");
      expect(text).not.toContain("1");
    });

    it("announces try-again without the answer for a wrong card", async () => {
      const user = userEvent.setup();
      const { container } = renderInGrid(
        <FlashcardActiveRound
          answerCard={promptCard}
          card={promptCard}
          cardChoices={cardChoices}
          isNeighborMode={true}
          numberChoices={numberChoices}
          onSubmitAnswer={vi.fn()}
          resolvedDirection="after"
          shouldShowCard={true}
          timeRemaining={30}
          timerDuration={30}
          timerEnabled={false}
        />
      );

      await user.click(screen.getByRole("button", { name: "Ace of Spades" }));

      const text = getLiveRegion(container).textContent ?? "";
      expect(text).toContain("Wrong answer. Try again!");
      expect(text).not.toContain("Four of Clubs");
    });

    it("still announces Correct for a right pick", async () => {
      const user = userEvent.setup();
      const { container } = renderInGrid(
        <FlashcardActiveRound
          answerCard={promptCard}
          card={promptCard}
          cardChoices={cardChoices}
          isNeighborMode={true}
          numberChoices={numberChoices}
          onSubmitAnswer={vi.fn()}
          resolvedDirection="after"
          shouldShowCard={true}
          timeRemaining={30}
          timerDuration={30}
          timerEnabled={false}
        />
      );

      await user.click(screen.getByRole("button", { name: "Four of Clubs" }));

      expect(getLiveRegion(container).textContent).toContain("Correct");
    });
  });
});
