import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { render } from "../../test-utils";
import type { PlayingCardPosition } from "../../types/stacks";
import { createDeckPosition } from "../../types/stacks";
import { FourOfClubs } from "../../types/suits/clubs";
import { TwoOfHearts } from "../../types/suits/hearts";
import { DistancePromptDisplay } from "./distance-prompt-display";

const COMPUTE_LABEL_REGEX = /Distance from Four of Clubs to Two of Hearts/u;
const APPLY_LABEL_REGEX = /Apply offset \+3 to Four of Clubs/u;
const APPLY_OFFSET_5_REGEX = /Apply offset 5 to Four of Clubs/u;

const promptCard: PlayingCardPosition = {
  card: FourOfClubs,
  index: createDeckPosition(1),
};

const targetCard: PlayingCardPosition = {
  card: TwoOfHearts,
  index: createDeckPosition(2),
};

describe("DistancePromptDisplay — compute mode", () => {
  it("renders both card images", () => {
    render(
      <DistancePromptDisplay
        display="compute"
        promptCard={promptCard}
        targetCard={targetCard}
      />
    );
    expect(screen.getByTestId("distance-prompt-card")).toBeInTheDocument();
    expect(screen.getByTestId("distance-target-card")).toBeInTheDocument();
  });

  it("marks the card images decorative (alt='') because the sr-only span announces the prompt", () => {
    render(
      <DistancePromptDisplay
        display="compute"
        promptCard={promptCard}
        targetCard={targetCard}
      />
    );
    // Decorative: the task is announced once by a visually-hidden span.
    expect(screen.getByTestId("distance-prompt-card")).toHaveAttribute(
      "alt",
      ""
    );
    expect(screen.getByTestId("distance-target-card")).toHaveAttribute(
      "alt",
      ""
    );
    expect(screen.getByText(COMPUTE_LABEL_REGEX)).toBeInTheDocument();
  });

  it("does not render the offset badge", () => {
    render(
      <DistancePromptDisplay
        display="compute"
        promptCard={promptCard}
        targetCard={targetCard}
      />
    );
    expect(
      screen.queryByTestId("distance-offset-badge")
    ).not.toBeInTheDocument();
  });
});

describe("DistancePromptDisplay — apply mode", () => {
  it("renders only the prompt card and the offset badge", () => {
    render(
      <DistancePromptDisplay
        convention="cyclic"
        display="apply"
        offset={5}
        promptCard={promptCard}
      />
    );
    expect(screen.getByTestId("distance-prompt-card")).toBeInTheDocument();
    expect(
      screen.queryByTestId("distance-target-card")
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("distance-offset-badge")).toBeInTheDocument();
  });

  it("marks the prompt card image decorative (alt='') because the sr-only span announces the apply task", () => {
    render(
      <DistancePromptDisplay
        convention="cyclic"
        display="apply"
        offset={5}
        promptCard={promptCard}
      />
    );
    // Decorative: the task is announced once by a visually-hidden span, so AT
    // reads neither the card name twice nor the badge's number alone.
    expect(screen.getByTestId("distance-prompt-card")).toHaveAttribute(
      "alt",
      ""
    );
    expect(screen.getByText(APPLY_OFFSET_5_REGEX)).toBeInTheDocument();
  });

  it("renders the offset as a bare number under cyclic convention", () => {
    render(
      <DistancePromptDisplay
        convention="cyclic"
        display="apply"
        offset={5}
        promptCard={promptCard}
      />
    );
    expect(screen.getByTestId("distance-offset-badge")).toHaveTextContent("5");
  });

  it("renders positive offset with explicit + sign under signed convention", () => {
    render(
      <DistancePromptDisplay
        convention="signed"
        display="apply"
        offset={5}
        promptCard={promptCard}
      />
    );
    expect(screen.getByTestId("distance-offset-badge")).toHaveTextContent("+5");
  });

  it("renders negative offset with - sign under signed convention", () => {
    render(
      <DistancePromptDisplay
        convention="signed"
        display="apply"
        offset={-3}
        promptCard={promptCard}
      />
    );
    expect(screen.getByTestId("distance-offset-badge")).toHaveTextContent("-3");
  });
});

describe("DistancePromptDisplay — accessibility", () => {
  it("compute mode announces the joint task to assistive tech via a screen-reader-only span", () => {
    render(
      <DistancePromptDisplay
        display="compute"
        promptCard={promptCard}
        targetCard={targetCard}
      />
    );
    expect(screen.getByText(COMPUTE_LABEL_REGEX)).toBeInTheDocument();
  });

  it("apply mode announces the joint task to assistive tech via a screen-reader-only span", () => {
    render(
      <DistancePromptDisplay
        convention="signed"
        display="apply"
        offset={3}
        promptCard={promptCard}
      />
    );
    expect(screen.getByText(APPLY_LABEL_REGEX)).toBeInTheDocument();
  });
});
