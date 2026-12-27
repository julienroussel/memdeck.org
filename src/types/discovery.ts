import type { Icon } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { AppRoute } from "../constants";
import type { DistanceConvention, DistanceMode } from "./distance";
import type { FlashcardMode } from "./flashcard";
import type { TrainingMode } from "./session";
import type { SpotCheckMode } from "./spot-check";

export type DiscoverySurface = "home" | "summary" | "stats";

export type UsageFlags = {
  modes: Record<TrainingMode, boolean>;
  flashcardModes: Record<FlashcardMode, boolean>;
  spotCheckModes: Record<SpotCheckMode, boolean>;
  distanceModes: Record<DistanceMode, boolean>;
  distanceConventions: Record<DistanceConvention, boolean>;
  /** Per mode: true once the user has completed a *timed* session of it. */
  timedModes: Record<TrainingMode, boolean>;
  mostUsedMode: TrainingMode | null;
};

export type FeatureSuggestion = {
  id: string;
  mode: TrainingMode;
  isUsed: (usage: UsageFlags) => boolean;
  /** Whole modes are always applicable; variants require the parent mode tried. */
  isApplicable: (usage: UsageFlags) => boolean;
  /** Lower sorts first. Whole modes outrank variants. */
  priority: number;
  route: AppRoute;
  /** Applied on mount by `useSuggestionDeepLink` through the target page's own guard and setter. */
  deepLink?:
    | {
        param: "try";
        value:
          | FlashcardMode
          | SpotCheckMode
          | DistanceMode
          | DistanceConvention;
      }
    | { param: "timed"; value: "1" };
  icon: Icon;
  i18n: { titleKey: ParseKeys; ctaKey?: ParseKeys };
};

/** `snoozedUntil` is a completed-session count, not a time. */
export type FeatureDiscoveryState = {
  dismissed: string[];
  snoozedUntil: number;
};
