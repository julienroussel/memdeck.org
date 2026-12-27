import type { StackLimits } from "../../types/stack-limits";

export const filterByRange = <T extends { position: number }>(
  entries: readonly T[],
  limits: StackLimits
): T[] =>
  entries.filter(
    ({ position }) => position >= limits.start && position <= limits.end
  );
