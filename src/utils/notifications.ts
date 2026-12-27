import { NOTIFICATION_CLOSE_TIMEOUT } from "../constants";

type WrongAnswerTranslate = (
  key: "common.wrongAnswerMessage" | "common.wrongAnswerTitle"
) => string;

export const buildWrongAnswerNotification = (
  t: WrongAnswerTranslate
): { autoClose: number; color: "red"; message: string; title: string } => ({
  autoClose: NOTIFICATION_CLOSE_TIMEOUT,
  color: "red" as const,
  message: t("common.wrongAnswerMessage"),
  title: t("common.wrongAnswerTitle"),
});
