import { describe, expect, it } from "vitest";
import { NOTIFICATION_CLOSE_TIMEOUT } from "../constants";
import { buildWrongAnswerNotification } from "./notifications";

describe("buildWrongAnswerNotification", () => {
  it("returns a notification with translated title and message", () => {
    const mockT = (key: string): string => key;
    expect(buildWrongAnswerNotification(mockT)).toEqual({
      autoClose: NOTIFICATION_CLOSE_TIMEOUT,
      color: "red",
      message: "common.wrongAnswerMessage",
      title: "common.wrongAnswerTitle",
    });
  });
});
