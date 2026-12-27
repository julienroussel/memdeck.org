import {
  Anchor,
  Box,
  Group,
  SimpleGrid,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { IconCircle, IconCircleCheck } from "@tabler/icons-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useFeatureDiscovery } from "../../hooks/use-feature-discovery";
import type { FeatureSuggestion } from "../../types/discovery";
import type { SessionRecord } from "../../types/session";
import { TRAINING_MODES } from "../../types/session";
import { deriveFeatureUsage } from "../../utils/feature-usage";
import {
  SUGGESTION_CATALOG,
  TOTAL_SUGGESTIONS,
} from "../../utils/suggestion-catalog";
import { MODE_LABELS } from "./stats-i18n";

const ITEMS_BY_MODE = TRAINING_MODES.map((mode) => ({
  items: SUGGESTION_CATALOG.filter((item) => item.mode === mode),
  mode,
}));

const ICON_SIZE = 18;

const LIST_RESET = {
  listStyleType: "none",
  margin: 0,
  paddingInlineStart: 0,
} as const;

interface ExplorationRowProps {
  item: FeatureSuggestion;
  onTry: (id: string) => void;
  used: boolean;
}

const ExplorationRow = ({ item, used, onTry }: ExplorationRowProps) => {
  const { t } = useTranslation();
  const pitch = t(item.i18n.titleKey);

  // ✓/○ follows `used` (completion), never dismissed-state. The icons are
  // decorative: the VisuallyHidden word carries the state (WCAG 1.4.1).
  if (used) {
    return (
      <Box component="li" role="listitem">
        <Group align="flex-start" gap="xs" wrap="nowrap">
          <IconCircleCheck
            aria-hidden="true"
            color="var(--mantine-color-green-6)"
            size={ICON_SIZE}
            style={{ flexShrink: 0 }}
          />
          <Text c="dimmed" flex={1} miw={0} size="sm">
            <VisuallyHidden>{t("discovery.explored")}: </VisuallyHidden>
            {pitch}
          </Text>
        </Group>
      </Box>
    );
  }

  const to = `${item.route}${
    item.deepLink ? `?${item.deepLink.param}=${item.deepLink.value}` : ""
  }`;
  const handleClick = () => onTry(item.id);

  // The Link sits inside the <li>, not as it, so the link role survives. Its
  // name "Not explored: {pitch}" states its purpose (WCAG 2.4.4).
  return (
    <Box component="li" role="listitem">
      <Anchor
        component={Link}
        display="block"
        onClick={handleClick}
        to={to}
        underline="hover"
      >
        <Group align="flex-start" gap="xs" wrap="nowrap">
          <IconCircle
            aria-hidden="true"
            size={ICON_SIZE}
            style={{ flexShrink: 0 }}
          />
          <Text flex={1} miw={0} size="sm">
            <VisuallyHidden>{t("discovery.notExplored")}: </VisuallyHidden>
            {pitch}
          </Text>
        </Group>
      </Anchor>
    </Box>
  );
};

interface StatsExplorationProps {
  readonly history: readonly SessionRecord[];
}

export const StatsExploration = ({ history }: StatsExplorationProps) => {
  const { t } = useTranslation();
  // Only `accept` from the hook: the count and the ✓/○ rows must both read the
  // `usage` derived below, so they can never disagree.
  const { accept } = useFeatureDiscovery();
  const usage = useMemo(() => deriveFeatureUsage(history), [history]);
  // Counted as useFeatureDiscovery counts, so it matches the home card's.
  const exploredCount = useMemo(
    () => SUGGESTION_CATALOG.filter((item) => item.isUsed(usage)).length,
    [usage]
  );

  // Re-tapping before a session completes re-fires the "accepted" event; the
  // "stats" label keeps those apart.
  const handleTry = (id: string) => accept(id, "stats");

  return (
    <>
      <Title order={2}>{t("discovery.explorationTitle")}</Title>
      <Text c="dimmed" size="sm">
        {t("discovery.progress", {
          explored: exploredCount,
          total: TOTAL_SUGGESTIONS,
        })}
      </Text>
      {/* No `isApplicable` filter, unlike the home card: the map's denominator
          stays TOTAL_SUGGESTIONS. */}
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
        {ITEMS_BY_MODE.map(({ mode, items }) => (
          <Stack gap="xs" key={mode}>
            <Title order={3} size="h5">
              {t(MODE_LABELS[mode])}
            </Title>
            <Stack component="ul" gap="xs" role="list" style={LIST_RESET}>
              {items.map((item) => (
                <ExplorationRow
                  item={item}
                  key={item.id}
                  onTry={handleTry}
                  used={item.isUsed(usage)}
                />
              ))}
            </Stack>
          </Stack>
        ))}
      </SimpleGrid>
    </>
  );
};
