import { ActionIcon, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { IconX } from "@tabler/icons-react";
import { useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useFeatureDiscovery } from "../hooks/use-feature-discovery";
import { analytics } from "../services/analytics";
import type { SessionRecord } from "../types/session";

interface SessionSummarySuggestionProps {
  onClose: () => void;
  /** The just-finished session: keeps the prompt same-mode and fresh. */
  record: SessionRecord;
}

export const SessionSummarySuggestion = ({
  record,
  onClose,
}: SessionSummarySuggestionProps) => {
  const { t } = useTranslation();
  const { nextSuggestion, accept, dismiss } = useFeatureDiscovery({
    completedRecord: record,
  });
  // `titleId` describes the generic "Try it" CTA by its suggestion (WCAG 2.4.4).
  const eyebrowId = useId();
  const titleId = useId();
  const suggestionId = nextSuggestion?.id;

  useEffect(() => {
    if (suggestionId) {
      analytics.trackFeatureSuggestionShown(suggestionId, "summary");
    }
  }, [suggestionId]);

  if (!nextSuggestion) {
    return null;
  }

  const { deepLink } = nextSuggestion;
  const to = `${nextSuggestion.route}${
    deepLink ? `?${deepLink.param}=${deepLink.value}` : ""
  }`;
  const Icon = nextSuggestion.icon;
  const handleTryIt = () => {
    accept(nextSuggestion.id, "summary");
    onClose();
  };
  // Leaves the modal open: dismissing the nudge is not dismissing the stats.
  const handleDismiss = () => {
    dismiss(nextSuggestion.id, "summary");
  };

  return (
    <Paper
      aria-labelledby={eyebrowId}
      component="section"
      p="sm"
      radius="md"
      shadow="xs"
      withBorder
    >
      <Stack gap="xs">
        <Text c="dimmed" fw={700} id={eyebrowId} size="xs" tt="uppercase">
          {t("discovery.summaryEyebrow")}
        </Text>
        <Group align="center" gap="sm" justify="space-between" wrap="nowrap">
          <Text id={titleId} size="sm">
            {t(nextSuggestion.i18n.titleKey)}
          </Text>
          <Group gap="xs" wrap="nowrap">
            <Button
              aria-describedby={titleId}
              component={Link}
              leftSection={<Icon aria-hidden="true" size={14} />}
              onClick={handleTryIt}
              size="xs"
              to={to}
              variant="light"
            >
              {t(nextSuggestion.i18n.ctaKey ?? "discovery.cta")}
            </Button>
            <ActionIcon
              aria-label={t("discovery.dismiss")}
              c="dimmed"
              onClick={handleDismiss}
              size="sm"
              variant="subtle"
            >
              <IconX aria-hidden="true" size={14} />
            </ActionIcon>
          </Group>
        </Group>
      </Stack>
    </Paper>
  );
};
