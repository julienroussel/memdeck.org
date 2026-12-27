import type { Icon } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import type { AppRoute } from "../constants";
import type { DistanceConvention, DistanceMode } from "./distance";
import type { FlashcardMode } from "./flashcard";
import type { TrainingMode } from "./session";
import type { SpotCheckMode } from "./spot-check";

export type DiscoverySurface = "home" | "summary" | "stats";

export interface UsageFlags {
  distanceConventions: Record<DistanceConvention, boolean>;
  distanceModes: Record<DistanceMode, boolean>;
  flashcardModes: Record<FlashcardMode, boolean>;
  modes: Record<TrainingMode, boolean>;
  mostUsedMode: TrainingMode | null;
  spotCheckModes: Record<SpotCheckMode, boolean>;
  /** Per mode: true once the user has completed a *timed* session of it. */
  timedModes: Record<TrainingMode, boolean>;
}

export interface FeatureSuggestion {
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
  i18n: { titleKey: ParseKeys; ctaKey?: ParseKeys };
  icon: Icon;
  id: string;
  /** Whole modes are always applicable; variants require the parent mode tried. */
  isApplicable: (usage: UsageFlags) => boolean;
  isUsed: (usage: UsageFlags) => boolean;
  mode: TrainingMode;
  /** Lower sorts first. Whole modes outrank variants. */
  priority: number;
  route: AppRoute;
}

/** `snoozedUntil` is a completed-session count, not a time. */
export interface FeatureDiscoveryState {
  dismissed: string[];
  snoozedUntil: number;
}
