export const GITHUB_URL = "https://github.com/julienroussel/memdeck.org";
export const LLMS_TXT_PATH = "/llms.txt";
export const LINKTREE_URL = "https://linktr.ee/julien.roussel";
export const MAGIC_LAB_URL = "https://themagiclab.app";
export const SELECTED_STACK_LSK = "memdeck-app-stack";
export const FLASHCARD_OPTION_LSK = "memdeck-app-flashcard-option";
export const FLASHCARD_TIMER_LSK = "memdeck-app-flashcard-timer";
export const ACAAN_TRAINER_TIMER_LSK = "memdeck-app-acaan-trainer-timer";
export const COLOR_SCHEME_LSK = "memdeck-app-color-scheme";
export const BLANK_CARD_IMAGE = "/cards/blank_card.svg";
export const NOTIFICATION_CLOSE_TIMEOUT = 2000;

export const DECK_SIZE = 52;

export const MAX_RANDOM_ATTEMPTS = 100;

export const DEFAULT_CHOICES_COUNT = 5;

export const SESSION_HISTORY_LSK = "memdeck-app-session-history";

export const ALL_TIME_STATS_LSK = "memdeck-app-all-time-stats";

export const MAX_SESSION_HISTORY = 500;

/**
 * Set when the page-exit save fails (no UI can be relied on then), read at the
 * next session start to tell the user, and cleared once surfaced or saved.
 */
export const LAST_SAVE_FAILED_LSK = "memdeck-app-last-save-failed";

export const CARD_ASPECT_RATIO = 333 / 234;
export const CARD_WIDTH = 120;
export const CARD_HEIGHT = Math.round(CARD_WIDTH * CARD_ASPECT_RATIO);
export const SPREAD_CARD_WIDTH = 100;
export const SPREAD_CARD_HEIGHT = Math.round(
  SPREAD_CARD_WIDTH * CARD_ASPECT_RATIO
);

export const SPOT_CHECK_MODE_LSK = "memdeck-app-spot-check-mode";
export const SPOT_CHECK_TIMER_LSK = "memdeck-app-spot-check-timer";
export const NEIGHBOR_DIRECTION_LSK = "memdeck-app-neighbor-direction";
export const DISTANCE_OPTION_LSK = "memdeck-app-distance-option";
export const DISTANCE_CONVENTION_LSK = "memdeck-app-distance-convention";
export const DISTANCE_TIMER_LSK = "memdeck-app-distance-timer";
export const LANGUAGE_LSK = "memdeck-app-language";
export const TOOLBOX_SECTIONS_LSK = "memdeck-app-toolbox-sections";

export const CHUNK_RELOAD_SSK = "memdeck-chunk-reload:";

export const LOCALE_RELOAD_SSK = "memdeck-locale-reload";

/**
 * Holds the breadcrumb's failedAt, so a newer breadcrumb invalidates it. Stops a
 * repeat notice in the same tab when clearing the breadcrumb cannot persist.
 */
export const LAST_SAVE_FAILED_SHOWN_SSK = "memdeck-app-last-save-failed-shown";

export const COMMIT_HASH_LSK = "memdeck-app-commit-hash";
export const PWA_INSTALL_DISMISSED_AT_LSK =
  "memdeck-app-pwa-install-dismissed-at";
export const PWA_INSTALL_PERMANENTLY_DISMISSED_LSK =
  "memdeck-app-pwa-install-permanently-dismissed";
export const PWA_INSTALL_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

export const WHATS_NEW_LAST_SEEN_LSK = "memdeck-app-whats-new-last-seen";

/** Separate from WHATS_NEW_LAST_SEEN_LSK so each entry is toast-announced at most once. */
export const WHATS_NEW_LAST_ANNOUNCED_LSK =
  "memdeck-app-whats-new-last-announced";

export const SITE_NAME = "MemDeck";
export const SITE_URL = "https://memdeck.org";

export const SHARE_NUDGE_DISMISSED_LSK = "memdeck-app-share-nudge-dismissed";

export const SHARE_NUDGE_MIN_SESSIONS = 5;

export const FEATURE_DISCOVERY_LSK = "memdeck-app-feature-discovery";

export const DISCOVERY_MIN_SESSIONS = 3;

/** Sessions for which one dismissal snoozes the whole discovery surface. */
export const DISCOVERY_SNOOZE_SESSIONS = 2;

/** public/404.html reads the same literal. */
export const ANALYTICS_CONSENT_LSK = "memdeck-app-analytics-consent";

export const STACK_LIMITS_LSK = "memdeck-app-stack-limits";
export const MIN_FLASHCARD_RANGE = 6;
export const MIN_SPOT_CHECK_RANGE = 10;
export const MIN_DISTANCE_RANGE = 6;
/** Key prefix: one key per stack, so a corrupt list resets only that stack's list. */
export const FOCUS_POSITIONS_LSK = "memdeck-app-focus-positions";
export const RANGE_PRESETS = [13, 26, 39, 52] as const;

/** Leading and trailing slash, so links and the sitemap never trip a 301 redirect. */
type RoutePath = "/" | `/${string}/`;

export const ROUTES = {
  about: "/about/",
  acaan: "/acaan/",
  distance: "/distance/",
  faq: "/faq/",
  flashcard: "/flashcard/",
  guide: "/guide/",
  home: "/",
  resources: "/resources/",
  spotCheck: "/spot-check/",
  stats: "/stats/",
  toolbox: "/toolbox/",
  whatsNew: "/whats-new/",
} as const satisfies Record<string, RoutePath>;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

/**
 * Spread into `manifest.shortcuts` by `vite.config.ts`. `AppRoute` keeps the
 * trailing slash: a 301 breaks the PWA install context (#582).
 */
export const PWA_SHORTCUTS = [
  {
    description: "Practice memorized deck with flashcard drills",
    name: "Flashcard",
    short_name: "Flashcard",
    url: ROUTES.flashcard,
  },
  {
    description: "Any Card At Any Number calculator",
    name: "ACAAN",
    short_name: "ACAAN",
    url: ROUTES.acaan,
  },
  {
    description:
      "Practice distance numbers between cards in your memorized stack",
    name: "Distance",
    short_name: "Distance",
    url: ROUTES.distance,
  },
  {
    description: "Memorized deck utilities",
    name: "Toolbox",
    short_name: "Toolbox",
    url: ROUTES.toolbox,
  },
] as const satisfies readonly {
  name: string;
  short_name: string;
  url: AppRoute;
  description: string;
}[];
