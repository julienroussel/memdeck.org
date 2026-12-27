import type { PlayingCard } from "./playingcard";

interface BaseCardSpreadProps {
  canMove?: boolean;
  degree?: number;
  hasCursor?: boolean;
  height?: string;
}

export type CardSpreadCardsProps = BaseCardSpreadProps & {
  items: { type: "cards"; data: PlayingCard[] };
  onItemClick?: (item: PlayingCard, index: number) => void;
};

type CardSpreadNumbersProps = BaseCardSpreadProps & {
  items: { type: "numbers"; data: number[] };
  onItemClick?: (item: number, index: number) => void;
  // Number items name their buttons by what the numbers mean: stack positions
  // (the default) or Distance offsets, which can be negative.
  numberLabel?: "position" | "distance";
};

export type CardSpreadProps = CardSpreadCardsProps | CardSpreadNumbersProps;

export const cardItems = (
  data: PlayingCard[]
): { type: "cards"; data: PlayingCard[] } => ({
  data,
  type: "cards",
});

export const numberItems = (
  data: number[]
): { type: "numbers"; data: number[] } => ({
  data,
  type: "numbers",
});

export const isPlayingCard = (
  item: PlayingCard | number
): item is PlayingCard =>
  typeof item === "object" &&
  item !== null &&
  "suit" in item &&
  "rank" in item &&
  "image" in item;
