import { Grid, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { buildBreadcrumbSchema, JsonLd } from "../../components/json-ld";
import { RevealButton } from "../../components/reveal-button";
import { SessionSummaryModal } from "../../components/session-summary-modal";
import { TrainingHeader } from "../../components/training-header";
import { MIN_DISTANCE_RANGE, ROUTES } from "../../constants";
import { useCardImagePreload } from "../../hooks/use-card-image-preload";
import { useDocumentMeta } from "../../hooks/use-document-meta";
import { usePausedTimerSettings } from "../../hooks/use-game-timer";
import { useRequiredStack } from "../../hooks/use-selected-stack";
import { useSession } from "../../hooks/use-session";
import { useStackLimits } from "../../hooks/use-stack-limits";
import {
  tryHandler,
  useSuggestionDeepLink,
} from "../../hooks/use-suggestion-deep-link";
import { isDistanceConvention, isDistanceMode } from "../../types/distance";
import { DistanceActiveRound } from "./distance-active-round";
import { DistanceRangeTooSmallAlert } from "./distance-range-too-small-alert";
import { DistanceSettingsContent } from "./distance-settings-content";
import { useDistanceGame } from "./use-distance-game";
import { useDistanceSettings } from "./use-distance-settings";

const ACTIVE_MODE_KEYS = {
  apply: "distance.activeModeApply",
  both: "distance.activeModeBoth",
  compute: "distance.activeModeCompute",
} as const;

const breadcrumbSchema = buildBreadcrumbSchema("Distance", ROUTES.distance);

export const Distance = () => {
  const { t } = useTranslation();
  useDocumentMeta({
    description: t("distance.pageDescription"),
    title: t("distance.pageTitle"),
  });
  useCardImagePreload();

  const { stackKey, stackOrder, stackName } = useRequiredStack();

  const {
    mode,
    convention,
    timerSettings,
    setTimerDuration,
    handleModeChange,
    handleConventionChange,
    handleTimerEnabledChange,
  } = useDistanceSettings();

  const deepLinkPending = useSuggestionDeepLink({
    onTimed: () => handleTimerEnabledChange(true),
    tryHandlers: [
      tryHandler(isDistanceMode, handleModeChange),
      tryHandler(isDistanceConvention, handleConventionChange),
    ],
  });

  const { limits, rangeSize } = useStackLimits(stackKey);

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
    distanceConvention: convention,
    distanceMode: mode,
    mode: "distance",
    stackKey,
    stackLimits: limits,
    timed: timerSettings.enabled,
  });

  const rangeTooSmall = rangeSize < MIN_DISTANCE_RANGE;

  // Pause the timer while the range is too small to play or the session summary
  // is open: the hook stays mounted (rules of hooks), so it would otherwise tick
  // on placeholder state and add phantom fails to the session.
  const effectiveTimerSettings = usePausedTimerSettings(
    timerSettings,
    rangeTooSmall || status.phase === "summary"
  );

  // Safe to invoke unconditionally even when rangeTooSmall: the reducer's
  // generateNextDistanceRound short-circuits to a `range-too-small` round
  // when cycleSize < MIN_DISTANCE_RANGE, the timer is force-disabled above,
  // and the page renders the alert instead of the prompt UI.
  const {
    score,
    card,
    round,
    convention: roundConvention,
    timeRemaining,
    timerDuration,
    submitAnswer,
    revealAnswer,
  } = useDistanceGame(
    stackOrder,
    stackName,
    mode,
    convention,
    effectiveTimerSettings,
    limits,
    { onAnswer: handleAnswer }
  );

  const activeModeLabel = t(ACTIVE_MODE_KEYS[mode]);

  return (
    <div className="fullMantineContainerHeight">
      <JsonLd data={breadcrumbSchema} />
      <Grid
        gap={0}
        overflow="hidden"
        style={{ display: "grid", height: "100%" }}
      >
        <Grid.Col span={12}>
          <TrainingHeader
            activeSession={activeSession}
            onStartSession={startSession}
            onStopSession={stopSession}
            rangeSize={rangeSize}
            score={score}
            sessionTooltip={t("session.startSessionTooltip")}
            settingsContent={
              <DistanceSettingsContent
                convention={convention}
                mode={mode}
                onConventionChange={handleConventionChange}
                onDurationChange={setTimerDuration}
                onModeChange={handleModeChange}
                onTimerEnabledChange={handleTimerEnabledChange}
                timerSettings={timerSettings}
              />
            }
            settingsTooltip={t("distance.settingsAriaLabel")}
            subtitle={activeModeLabel}
            title={t("distance.title")}
          />
          <Text c="dimmed" mb="xs" size="sm">
            {t("distance.pageDescription")}
          </Text>
          <span aria-hidden="true" className="sr-only">
            {t("distance.seoIntro")}
          </span>
        </Grid.Col>

        {round.display === "range-too-small" ? (
          <DistanceRangeTooSmallAlert />
        ) : (
          <DistanceActiveRound
            card={card}
            round={round}
            roundConvention={roundConvention}
            submitAnswer={submitAnswer}
            timeRemaining={timeRemaining}
            timerDuration={timerDuration}
            timerSettings={timerSettings}
          />
        )}
      </Grid>
      {status.phase === "summary" && (
        <SessionSummaryModal
          onDismiss={dismissSummary}
          onNewSession={startNewSession}
          summary={status.summary}
        />
      )}
      {status.phase !== "summary" && !rangeTooSmall && (
        <RevealButton onReveal={revealAnswer} />
      )}
    </div>
  );
};
