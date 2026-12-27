type DurationTranslate = (
  key: "common.durationSeconds" | "common.durationMinutesSeconds",
  options: { minutes?: number; seconds: number }
) => string;

export const formatDuration = (
  seconds: number,
  t: DurationTranslate
): string => {
  const totalSeconds = Math.round(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) {
    return t("common.durationSeconds", { seconds: secs });
  }
  return t("common.durationMinutesSeconds", { minutes: mins, seconds: secs });
};

export const calculateAccuracy = (successes: number, fails: number): number => {
  const total = successes + fails;
  if (total === 0) {
    return 0;
  }
  return successes / total;
};

export const toAccuracyPercent = (accuracy: number): number =>
  Math.round(accuracy * 100);
