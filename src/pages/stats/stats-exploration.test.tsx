import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UseFeatureDiscoveryResult } from "../../hooks/use-feature-discovery";
import { render } from "../../test-utils";
import { makeSessionRecord } from "../../test-utils/session-factories";
import { StatsExploration } from "./stats-exploration";

const POSITION_ALONE = /position alone/u;
const NEIGHBOR_LINK_NAME = /Not explored:.*before or after/u;
const ACAAN_LINK_NAME = /Not explored:.*Any Card At Any Number/u;

const mockAccept = vi.fn();
let hookValue: UseFeatureDiscoveryResult;

vi.mock("../../hooks/use-feature-discovery", () => ({
  useFeatureDiscovery: () => hookValue,
}));

// Marks exactly one catalog item used: `flashcard-numberonly`.
const numberOnlyHistory = [
  makeSessionRecord({
    flashcardMode: "numberonly",
    id: "s1",
    mode: "flashcard",
  }),
];

beforeEach(() => {
  mockAccept.mockReset();
  hookValue = {
    accept: mockAccept,
    dismiss: vi.fn(),
    exploredCount: 0,
    nextSuggestion: null,
    totalCount: 13,
  };
});

describe("StatsExploration", () => {
  it("shows the explored count derived from session history", () => {
    render(<StatsExploration history={numberOnlyHistory} />);

    expect(screen.getByText("1 of 13 explored")).toBeInTheDocument();
  });

  it("marks a completed item explored and not tappable", () => {
    render(<StatsExploration history={numberOnlyHistory} />);

    expect(screen.getByText("Explored:")).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: POSITION_ALONE })
    ).not.toBeInTheDocument();
    expect(screen.getByText(POSITION_ALONE)).toBeInTheDocument();
  });

  it("renders untried items as deep-linked, tappable rows", () => {
    render(<StatsExploration history={numberOnlyHistory} />);

    expect(
      screen.getByRole("link", { name: NEIGHBOR_LINK_NAME })
    ).toHaveAttribute("href", "/flashcard/?try=neighbor");
    expect(screen.getByRole("link", { name: ACAAN_LINK_NAME })).toHaveAttribute(
      "href",
      "/acaan/"
    );
  });

  it("routes a tap through accept(id, 'stats')", async () => {
    const user = userEvent.setup();
    render(<StatsExploration history={numberOnlyHistory} />);

    await user.click(screen.getByRole("link", { name: NEIGHBOR_LINK_NAME }));

    expect(mockAccept).toHaveBeenCalledWith("flashcard-neighbor", "stats");
  });

  it("shows the full 13-item map for a user with zero explored items", () => {
    // A cardonly session completes no catalog item (no flashcard whole-mode tile).
    render(
      <StatsExploration
        history={[
          makeSessionRecord({
            flashcardMode: "cardonly",
            id: "s1",
            mode: "flashcard",
          }),
        ]}
      />
    );

    expect(screen.getByText("0 of 13 explored")).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(13);
  });

  it("marks every item explored with no tappable rows when all 13 are tried", () => {
    render(
      <StatsExploration
        history={[
          makeSessionRecord({
            flashcardMode: "numberonly",
            id: "f1",
            mode: "flashcard",
            timed: true,
          }),
          makeSessionRecord({
            flashcardMode: "neighbor",
            id: "f2",
            mode: "flashcard",
          }),
          makeSessionRecord({
            id: "s1",
            mode: "spotcheck",
            spotCheckMode: "swapped",
            timed: true,
          }),
          makeSessionRecord({
            id: "s2",
            mode: "spotcheck",
            spotCheckMode: "moved",
          }),
          makeSessionRecord({
            distanceConvention: "signed",
            distanceMode: "apply",
            id: "d1",
            mode: "distance",
            timed: true,
          }),
          makeSessionRecord({ id: "a1", mode: "acaan", timed: true }),
        ]}
      />
    );

    expect(screen.getByText("13 of 13 explored")).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("groups items under their mode headings", () => {
    render(<StatsExploration history={[]} />);

    expect(
      screen.getByRole("heading", { name: "Flashcard" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Spot Check" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Distance" })
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "ACAAN" })).toBeInTheDocument();
  });
});
