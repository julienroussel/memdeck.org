import { notifications } from "@mantine/notifications";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { STACK_LIMITS_LSK } from "../constants";
import { analytics } from "../services/analytics";
import { eventBus } from "../services/event-bus";
import type { StackLimits, StackLimitsRecord } from "../types/stack-limits";
import {
  DEFAULT_STACK_LIMITS,
  getRangeSize,
  isFullDeck,
  isStackLimitsRecord,
} from "../types/stack-limits";
import type { StackKey } from "../types/stacks";
import { createDeckPosition, stacks } from "../types/stacks";
import { probeStoredValue, useLocalDb } from "../utils/localstorage";
import {
  handleLocalDbWriteFailed,
  reportLocalDbCorruption,
} from "../utils/localstorage-telemetry";

interface UseStackLimitsResult {
  isFullDeck: boolean;
  limits: StackLimits;
  rangeSize: number;
  setLimits: (limits: StackLimits) => void;
}

// A corrupt blob reads as the default `{}`, so a write would merge into it and
// erase every other stack's range: writes stay locked instead.
const STACK_LIMITS_CORRUPT_NOTIFICATION_ID = "stack-limits-corrupt";
export const useStackLimits = (stackKey: StackKey): UseStackLimitsResult => {
  const { t } = useTranslation();
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const [record, setRecord] = useLocalDb<StackLimitsRecord>(
    STACK_LIMITS_LSK,
    {},
    isStackLimitsRecord,
    {
      onCorrupt: reportLocalDbCorruption,
      onWriteFailed: handleLocalDbWriteFailed,
    }
  );

  // Safe in a mount effect: `handleSetLimits` only runs from event handlers,
  // which follow mount effects. The null latch absorbs StrictMode's re-run.
  const corruptRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (corruptRef.current !== null) {
      return;
    }
    const probe = probeStoredValue(STACK_LIMITS_LSK, isStackLimitsRecord);
    const corrupt = probe.status === "corrupt" || probe.status === "read-error";
    corruptRef.current = corrupt;
    if (corrupt) {
      analytics.trackError(new Error("stackLimits-corrupt"));
      notifications.show({
        color: "red",
        id: STACK_LIMITS_CORRUPT_NOTIFICATION_ID,
        message: tRef.current("errors.stackLimitsCorrupt.message"),
        title: tRef.current("errors.stackLimitsCorrupt.title"),
      });
    }
  }, []);

  const rawStart = record[stackKey]?.start;
  const rawEnd = record[stackKey]?.end;
  const limits: StackLimits = useMemo(
    () =>
      rawStart !== undefined && rawEnd !== undefined
        ? {
            end: createDeckPosition(rawEnd),
            start: createDeckPosition(rawStart),
          }
        : DEFAULT_STACK_LIMITS,
    [rawStart, rawEnd]
  );

  const handleSetLimits = useCallback(
    (newLimits: StackLimits): void => {
      // Re-shown (Mantine dedupes by id) so each refused write explains itself.
      if (corruptRef.current === true) {
        notifications.show({
          color: "red",
          id: STACK_LIMITS_CORRUPT_NOTIFICATION_ID,
          message: tRef.current("errors.stackLimitsCorrupt.message"),
          title: tRef.current("errors.stackLimitsCorrupt.title"),
        });
        return;
      }
      setRecord(
        (prev) => ({
          ...prev,
          [stackKey]: {
            end: newLimits.end,
            start: newLimits.start,
          },
        }),
        {
          // Only on a persisted write, so quota/ITP failures don't inflate GA.
          onSuccess: () => {
            eventBus.emit.STACK_LIMITS_CHANGED({
              end: newLimits.end,
              rangeSize: newLimits.end - newLimits.start + 1,
              stackName: stacks[stackKey].name,
              start: newLimits.start,
            });
          },
        }
      );
    },
    [stackKey, setRecord]
  );

  const rangeSize = getRangeSize(limits);
  const full = isFullDeck(limits);

  return {
    isFullDeck: full,
    limits,
    rangeSize,
    setLimits: handleSetLimits,
  };
};
