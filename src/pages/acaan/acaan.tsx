import {
  Button,
  Grid,
  Group,
  Image,
  NumberInput,
  Space,
  Stack,
  Text,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { buildBreadcrumbSchema, JsonLd } from "../../components/json-ld";
import { NumberCard } from "../../components/number-card";
import { RevealButton } from "../../components/reveal-button";
import { SessionSummaryModal } from "../../components/session-summary-modal";
import { TimerDisplay } from "../../components/timer-display";
import { TimerSettingsControl } from "../../components/timer-settings-control";
import { TrainingHeader } from "../../components/training-header";
import { CARD_HEIGHT, CARD_WIDTH, ROUTES } from "../../constants";
import { useCardImagePreload } from "../../hooks/use-card-image-preload";
import { useDocumentMeta } from "../../hooks/use-document-meta";
import { useFormatCardName } from "../../hooks/use-format-card-name";
import { usePausedTimerSettings } from "../../hooks/use-game-timer";
import { useRequiredStack } from "../../hooks/use-selected-stack";
import { useSession } from "../../hooks/use-session";
import { useSuggestionDeepLink } from "../../hooks/use-suggestion-deep-link";
import { useAcaanGame } from "./use-acaan-game";
import { useAcaanSettings } from "./use-acaan-settings";
import { useCutDepthInput } from "./use-cut-depth-input";

const breadcrumbSchema = buildBreadcrumbSchema("ACAAN", ROUTES.acaan);

export const Acaan = () => {
  const { t } = useTranslation();
  const formatCardName = useFormatCardName();
  useDocumentMeta({
    description: t("acaan.pageDescription"),
    title: t("acaan.pageTitle"),
  });
  useCardImagePreload();
  const { stackKey, stackOrder, stackName } = useRequiredStack();
  const { timerSettings, setTimerDuration, handleTimerEnabledChange } =
    useAcaanSettings();

  const deepLinkPending = useSuggestionDeepLink({
    onTimed: () => handleTimerEnabledChange(true),
  });

  const {
    status,
    startSession,
    handleAnswer,
    startNewSession,
    activeSession,
    stopSession,
    dismissSummary,
  } = useSession({
    autoStart: !deepLinkPending,
    mode: "acaan",
    stackKey,
    timed: timerSettings.enabled,
  });

  const gameTimerSettings = usePausedTimerSettings(
    timerSettings,
    status.phase === "summary"
  );

  const {
    scenario,
    score,
    timeRemaining,
    timerDuration,
    submitAnswer,
    revealAnswer,
  } = useAcaanGame(stackOrder, stackName, gameTimerSettings, {
    onAnswer: handleAnswer,
  });

  const {
    cutDepth,
    maxCutDepth,
    handleCutDepthChange,
    handleCheckAnswer,
    handleKeyDown,
  } = useCutDepthInput(submitAnswer, scenario);

  return (
    <div className="fullMantineContainerHeight">
      <JsonLd data={breadcrumbSchema} />
      <Grid
        gap={0}
        overflow="hidden"
        style={{
          display: "grid",
          height: "100%",
        }}
      >
        <Grid.Col span={12}>
          <TrainingHeader
            activeSession={activeSession}
            onStartSession={startSession}
            onStopSession={stopSession}
            score={score}
            sessionTooltip={t("session.startSessionTooltip")}
            settingsContent={
              <Stack gap="md" p="xs">
                <TimerSettingsControl
                  onDurationChange={setTimerDuration}
                  onEnabledChange={handleTimerEnabledChange}
                  timerSettings={timerSettings}
                />
              </Stack>
            }
            settingsTooltip={t("acaan.settingsAriaLabel")}
            title={t("acaan.title")}
          />
          <Text c="dimmed" mb="xs" size="sm">
            {t("acaan.pageDescription")}
          </Text>
          <span aria-hidden="true" className="sr-only">
            {t("acaan.seoIntro")}
          </span>
        </Grid.Col>
        <Grid.Col span={12}>
          <Space h="xl" />
          {timerSettings.enabled ? (
            <TimerDisplay
              timeRemaining={timeRemaining}
              timerDuration={timerDuration}
            />
          ) : null}
          <Group align="center" gap="xl" justify="center">
            <Image
              alt={formatCardName(scenario.card)}
              className="cardShadow"
              h={CARD_HEIGHT}
              src={scenario.card.image}
              w={CARD_WIDTH}
            />
            <Text aria-hidden="true" fw={700} size="xl">
              →
            </Text>
            <NumberCard
              fontSize={60}
              number={scenario.targetPosition}
              width={CARD_WIDTH}
            />
          </Group>
          <Space h="xl" />
          <Group gap="md" justify="center">
            <NumberInput
              allowDecimal={false}
              allowNegative={false}
              aria-label={t("acaan.cutDepthAriaLabel")}
              inputMode="numeric"
              max={maxCutDepth}
              min={0}
              onChange={handleCutDepthChange}
              onKeyDown={handleKeyDown}
              placeholder={t("acaan.cutDepthPlaceholder")}
              size="md"
              value={cutDepth}
              w={140}
            />
            <Button
              disabled={cutDepth === ""}
              onClick={handleCheckAnswer}
              size="md"
            >
              {t("common.check")}
            </Button>
          </Group>
        </Grid.Col>
        <Grid.Col span={12} style={{ height: "100%" }} />
      </Grid>
      {status.phase === "summary" && (
        <SessionSummaryModal
          onDismiss={dismissSummary}
          onNewSession={startNewSession}
          summary={status.summary}
        />
      )}
      {status.phase !== "summary" && <RevealButton onReveal={revealAnswer} />}
    </div>
  );
};
