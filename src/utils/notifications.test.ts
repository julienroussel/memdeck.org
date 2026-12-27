import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_CLOSE_TIMEOUT } from "../constants";
import { buildWrongAnswerNotification } from "./notifications";

describe("buildWrongAnswerNotification", () => {
  it("returns a notification with translated title and message", () => {
    // `as` justified: `TFunction`'s overloads are bound to the typed locale; a
    // mock satisfying them would duplicate every signature.
    const mockT = ((key: string) => key) as unknown as TFunction;
    expect(buildWrongAnswerNotification(mockT)).toEqual({
      autoClose: NOTIFICATION_CLOSE_TIMEOUT,
      color: "red",
      message: "common.wrongAnswerMessage",
      title: "common.wrongAnswerTitle",
    });
  });
});
