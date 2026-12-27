import { useCallback, useState } from "react";
import { DECK_SIZE } from "../../constants";
import type { AcaanScenario } from "../../utils/acaan-scenario";

const MAX_CUT_DEPTH = DECK_SIZE - 1;

const isValidCutDepth = (value: number): boolean =>
  Number.isInteger(value) && value >= 0 && value <= MAX_CUT_DEPTH;

interface CutDepthDraft {
  scenario: AcaanScenario;
  value: number | "";
}

/**
 * @param scenario - A fresh object per round: input typed for an earlier one is
 * dropped, so digits left by a timeout or a reveal never carry over.
 */
export const useCutDepthInput = (
  submitAnswer: (depth: number) => void,
  scenario: AcaanScenario
): {
  cutDepth: number | "";
  maxCutDepth: number;
  handleCutDepthChange: (value: string | number) => void;
  handleCheckAnswer: () => void;
  handleKeyDown: (
    event: Pick<React.KeyboardEvent, "key" | "preventDefault">
  ) => void;
} => {
  const [draft, setDraft] = useState<CutDepthDraft>({ scenario, value: "" });
  const cutDepth = draft.scenario === scenario ? draft.value : "";

  const handleCutDepthChange = useCallback(
    (value: string | number) => {
      setDraft({ scenario, value: value === "" ? "" : Number(value) });
    },
    [scenario]
  );

  const handleCheckAnswer = useCallback(() => {
    if (cutDepth === "") {
      return;
    }
    if (!isValidCutDepth(cutDepth)) {
      return;
    }
    submitAnswer(cutDepth);
    setDraft({ scenario, value: "" });
  }, [cutDepth, scenario, submitAnswer]);

  const handleKeyDown = useCallback(
    (event: Pick<React.KeyboardEvent, "key" | "preventDefault">) => {
      if (event.key === "Enter" && cutDepth !== "") {
        event.preventDefault();
        handleCheckAnswer();
      }
    },
    [cutDepth, handleCheckAnswer]
  );

  return {
    cutDepth,
    handleCheckAnswer,
    handleCutDepthChange,
    handleKeyDown,
    maxCutDepth: MAX_CUT_DEPTH,
  };
};
