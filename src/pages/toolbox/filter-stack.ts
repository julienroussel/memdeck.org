import type { PlayingCard } from "../../types/playingcard";
import type { Stack } from "../../types/stacks";

interface StackEntry {
  card: PlayingCard;
  position: number;
}

export const filterStack = (
  stackOrder: Stack,
  query: string,
  formatName: (card: PlayingCard) => string
): StackEntry[] => {
  const entries: StackEntry[] = stackOrder.map((card, index) => ({
    card,
    position: index + 1,
  }));

  const trimmed = query.trim().toLowerCase();
  if (trimmed === "") {
    return entries;
  }

  return entries.filter(
    ({ position, card }) =>
      formatName(card).toLowerCase().includes(trimmed) ||
      card.rank.toLowerCase().includes(trimmed) ||
      String(position).includes(trimmed)
  );
};
