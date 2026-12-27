import { Button, Group, Text } from "@mantine/core";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DECK_SIZE } from "../constants";
import type { SessionConfig } from "../types/session";
import { SESSION_PRESETS } from "../types/session";

interface SessionStartControlsProps {
  onAfterStart?: () => void;
  onStart: (config: SessionConfig) => void;
  rangeSize?: number;
}

export const SessionStartControls = ({
  onStart,
  onAfterStart,
  rangeSize,
}: SessionStartControlsProps) => {
  const { t } = useTranslation();
  const effectiveRange = Math.max(1, rangeSize ?? DECK_SIZE);

  // Every preset stays on offer whatever the range: each question is drawn at
  // random from the range, so a session can be longer than the range itself.
  const visiblePresets = useMemo(() => {
    const presets: number[] = [...SESSION_PRESETS];
    if (effectiveRange < DECK_SIZE && !presets.includes(effectiveRange)) {
      presets.push(effectiveRange);
    }
    return presets.sort((a, b) => a - b);
  }, [effectiveRange]);

  const handlePresetClick = useCallback(
    (preset: number) => {
      onStart({ totalQuestions: preset, type: "structured" });
      onAfterStart?.();
    },
    [onStart, onAfterStart]
  );

  const handlePresetButtonClick = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const preset = Number(event.currentTarget.dataset.preset);
      handlePresetClick(preset);
    },
    [handlePresetClick]
  );

  return (
    <Group align="center" gap="xs">
      <Text c="dimmed" size="sm">
        {t("session.startSession")}
      </Text>
      {visiblePresets.map((preset) => (
        <Button
          aria-label={t("session.startPresetAriaLabel", { count: preset })}
          data-preset={preset}
          key={preset}
          onClick={handlePresetButtonClick}
          size="compact-sm"
          variant="light"
        >
          {preset}
        </Button>
      ))}
    </Group>
  );
};
