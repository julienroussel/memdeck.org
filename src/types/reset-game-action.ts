import type { Stack } from "./stacks";

export interface BaseResetGameAction {
  stackOrder: Stack;
  timerDuration: number;
}
