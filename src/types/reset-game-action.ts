import type { Stack } from "./stacks";

export type BaseResetGameAction = {
  stackOrder: Stack;
  timerDuration: number;
};
