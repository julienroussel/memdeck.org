import { Box } from "@mantine/core";
import type { MouseEvent, ReactNode } from "react";
import { cssVarCounterStyle } from "../../utils/style";

interface SpreadItemProps {
  children: ReactNode;
  hasCursor: boolean;
  index: number;
  kind: "card" | "number";
  label: string;
  onClick: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
  size: number;
}

// One component for both kinds keeps the element type per position, so DOM
// nodes are reused across card/number switches. Display-only items render as
// a named image, not an inert button that would add a tab stop.
export const SpreadItem = ({
  kind,
  index,
  size,
  label,
  hasCursor,
  onClick,
  children,
}: SpreadItemProps) => {
  const counterStyle = cssVarCounterStyle(index, size, 0);

  if (onClick === undefined && kind === "card") {
    return (
      <Box
        aria-label={label}
        className="cardSpreadCard"
        role="img"
        style={counterStyle}
      >
        {children}
      </Box>
    );
  }

  if (onClick === undefined) {
    return (
      <Box className="cardSpreadCard" style={counterStyle}>
        {children}
      </Box>
    );
  }

  return (
    <button
      aria-label={label}
      className="cardSpreadCard"
      data-card-index={kind === "card" ? index : undefined}
      data-number-index={kind === "number" ? index : undefined}
      onClick={onClick}
      style={{
        cursor: hasCursor ? "pointer" : "default",
        ...counterStyle,
      }}
      type="button"
    >
      {children}
    </button>
  );
};
