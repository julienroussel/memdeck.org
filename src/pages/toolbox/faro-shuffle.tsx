import {
  Group,
  Image,
  NumberInput,
  SegmentedControl,
  Stack,
  Table,
  Text,
} from "@mantine/core";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CARD_ASPECT_RATIO } from "../../constants";
import { useFormatCardName } from "../../hooks/use-format-card-name";
import { useRequiredStack } from "../../hooks/use-selected-stack";
import { includes } from "../../utils/includes";
import type { FaroType } from "./apply-faro";
import { applyFaro, FARO_TYPES } from "./apply-faro";

const THUMBNAIL_WIDTH = 40;
const THUMBNAIL_HEIGHT = Math.round(THUMBNAIL_WIDTH * CARD_ASPECT_RATIO);

const MIN_COUNT = 0;
const MAX_COUNT = 52;

export const FaroShuffle = () => {
  const { t } = useTranslation();
  const { stackOrder } = useRequiredStack();
  const [faroType, setFaroType] = useState<FaroType>("out");
  const [count, setCount] = useState<number>(1);

  const formatCardName = useFormatCardName();

  const result = useMemo(
    () => applyFaro(stackOrder, faroType, count),
    [stackOrder, faroType, count]
  );

  const handleTypeChange = (value: string) => {
    if (includes(FARO_TYPES, value)) {
      setFaroType(value);
    }
  };

  const handleCountChange = (value: string | number) => {
    if (typeof value === "number") {
      setCount(value);
    }
  };

  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Text fw={500} size="sm">
          {t("toolbox.faro.typeLabel")}
        </Text>
        <SegmentedControl
          aria-label={t("toolbox.faro.typeLabel")}
          data={[
            { label: t("toolbox.faro.out"), value: "out" },
            { label: t("toolbox.faro.in"), value: "in" },
          ]}
          onChange={handleTypeChange}
          value={faroType}
        />
      </Stack>

      <NumberInput
        label={t("toolbox.faro.countLabel")}
        max={MAX_COUNT}
        min={MIN_COUNT}
        onChange={handleCountChange}
        value={count}
      />

      <Table aria-label={t("toolbox.faro.title")} striped>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("toolbox.faro.position")}</Table.Th>
            <Table.Th>{t("toolbox.faro.card")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {result.map((card, index) => (
            <Table.Tr key={`${card.rank}-${card.suit}`}>
              <Table.Td>{index + 1}</Table.Td>
              <Table.Td>
                <Group gap={8} wrap="nowrap">
                  <Image
                    alt=""
                    h={THUMBNAIL_HEIGHT}
                    src={card.image}
                    w={THUMBNAIL_WIDTH}
                  />
                  {formatCardName(card)}
                </Group>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Stack>
  );
};
