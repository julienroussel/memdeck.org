import { Grid, Space } from "@mantine/core";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { CardSpread } from "../../components/card-spread/card-spread";
import { TimerDisplay } from "../../components/timer-display";
import type { PlayingCard } from "../../types/playingcard";
import type { PlayingCardPosition } from "../../types/stacks";
import type { cardItems, numberItems } from "../../types/typeguards";
import type { ResolvedDirection } from "../../utils/neighbor";
import { FlashcardCardDisplay } from "./flashcard-card-display";

interface FlashcardActiveRoundProps {
  answerCard: PlayingCardPosition;
  card: PlayingCardPosition;
  cardChoices: ReturnType<typeof cardItems>;
  isNeighborMode: boolean;
  numberChoices: ReturnType<typeof numberItems>;
  onSubmitAnswer: (item: PlayingCard | number, index: number) => void;
  resolvedDirection: ResolvedDirection | null;
  shouldShowCard: boolean;
  timeRemaining: number;
  timerDuration: number;
  timerEnabled: boolean;
}

interface Announcement {
  id: number;
  text: string;
}

export const FlashcardActiveRound = ({
  card,
  answerCard,
  isNeighborMode,
  resolvedDirection,
  shouldShowCard,
  timerEnabled,
  timeRemaining,
  timerDuration,
  numberChoices,
  cardChoices,
  onSubmitAnswer,
}: FlashcardActiveRoundProps) => {
  const { t } = useTranslation();
  const [announcement, setAnnouncement] = useState<Announcement>({
    id: 0,
    text: "",
  });

  const announce = useCallback((text: string) => {
    setAnnouncement((prev) => ({ id: prev.id + 1, text }));
  }, []);

  const showNumberChoices = !isNeighborMode && shouldShowCard;

  // A wrong pick does not advance the question, so the announcement must not
  // reveal the answer: it mirrors the visible "Wrong answer / Try again!" toast.
  const wrongAnswerText = `${t("common.wrongAnswerTitle")}. ${t("common.wrongAnswerMessage")}`;

  const handleNumberClick = useCallback(
    (value: number, index: number) => {
      const correct = value === answerCard.index;
      announce(correct ? t("flashcard.answerCorrect") : wrongAnswerText);
      onSubmitAnswer(value, index);
    },
    [answerCard, announce, onSubmitAnswer, t, wrongAnswerText]
  );

  const handleCardClick = useCallback(
    (value: PlayingCard, index: number) => {
      const correct =
        value.suit === answerCard.card.suit &&
        value.rank === answerCard.card.rank;
      announce(correct ? t("flashcard.answerCorrect") : wrongAnswerText);
      onSubmitAnswer(value, index);
    },
    [answerCard, announce, onSubmitAnswer, t, wrongAnswerText]
  );

  return (
    <>
      <span aria-atomic="true" aria-live="polite" className="sr-only">
        {announcement.text}
        {announcement.id % 2 === 1 ? "​" : ""}
      </span>
      <Grid.Col span={12}>
        <Space h="xl" />
        {timerEnabled ? (
          <TimerDisplay
            timeRemaining={timeRemaining}
            timerDuration={timerDuration}
          />
        ) : null}
        <FlashcardCardDisplay
          card={card}
          isNeighborMode={isNeighborMode}
          resolvedDirection={resolvedDirection}
          shouldShowCard={shouldShowCard}
        />
        <Space h="xl" />
      </Grid.Col>
      <Grid.Col span={12} style={{ height: "100%" }}>
        {showNumberChoices ? (
          <CardSpread
            canMove={false}
            hasCursor={true}
            items={numberChoices}
            onItemClick={handleNumberClick}
          />
        ) : (
          <CardSpread
            canMove={false}
            hasCursor={true}
            items={cardChoices}
            onItemClick={handleCardClick}
          />
        )}
      </Grid.Col>
    </>
  );
};
