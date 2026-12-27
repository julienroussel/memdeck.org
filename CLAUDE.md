# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

MemDeck is a memorized deck training tool for magicians and memory enthusiasts. It helps users master famous memorized deck systems (Mnemonica, Aronson, Memorandum, Redford, Particle, Elephant, Infinity, Intuitiva Santi) through flashcard exercises and utilities.

The project is a React SPA using TypeScript, Mantine UI, and Vite. It runs entirely client-side with no backend, using localStorage for persistence.

## Code Priorities

**Correctness > Readability > Testability > Simplicity > Performance.**

Never sacrifice readability or testability for performance unless profiling proves it necessary. Prefer clear, obvious code over clever code. Explicit duplication is better than the wrong abstraction — but refactor once a pattern appears 3+ times.

## Verification Protocol

- **Verify before citing.** Before referencing any file path, function name, export, or type in your response or in code you write, confirm it exists via `mcp__codebase-memory-mcp__search_graph` / `get_code_snippet` / `trace_path` first; fall back to `Read`/`Grep` only for text content. Do not rely on this CLAUDE.md, prior-conversation recall, or memory as the source of truth for code locations — those can drift. The codebase is authoritative.
- **Verify before declaring done.** After changes to `src/**` or `scripts/**`, run the Definition of Done below. A passing type-check alone is not sufficient once UI, routing, or tests are involved.
- **If you can't actually run it, say so.** For UI changes you can't exercise in a browser, state that explicitly instead of claiming success. Type-checks and unit tests verify code correctness, not feature correctness.

### Lint invocation

When running the linter in this repo, ALWAYS invoke it as `rtk proxy pnpm run lint`, never `pnpm run lint`. The plain form is silently rewritten to `rtk lint` by the user-level RTK PreToolUse hook, which buffers Biome's full output for filtering and OOMs on full-repo runs in Claude sessions. `rtk proxy` keeps RTK's command tracking but skips the output filter and does not OOM. This applies to `/verify`, plan execution, and any ad-hoc invocation. The per-file `ultracite fix <path>` PostToolUse hook is unaffected and stays as-is.

### Definition of Done (run in order; stop at first failure)

1. `pnpm run typecheck`
2. `rtk proxy pnpm run lint` (see "Lint invocation")
3. `pnpm run knip` — catches unused exports, dependencies, and files. Runs in seconds.
4. `pnpm run fta` — file-complexity check; CI fails on regressions.
5. `pnpm run test:coverage` — runs the full unit suite **and** enforces the per-directory coverage ratchets in `vitest.config.ts`. Use this in place of `pnpm run test` for DoD.
6. `pnpm run lint:e2e-no-wait` — fails if any `waitForTimeout(` is reintroduced in `e2e/`. See `.claude/rules/pwa-and-lazy-loading.md` for the rationale.
7. `pnpm run tla`: model-checks every `tla/*.tla.ts` (about 20 s). If you changed code a model restates by hand, update that model in the same change; `tla/README.md` lists which.
8. `pnpm run test:e2e` — when you changed routing, page chrome, or a user-facing flow. Otherwise skip; it's slow.
9. `pnpm run build` — when you changed `vite.config.ts`, `scripts/**`, `index.html`, or anything under `public/`.

A `/verify` slash command exists (`.claude/commands/verify.md`) that runs steps 1–7.

## Development Commands

```bash
# Start development server
pnpm run dev

# Run linter (Ultracite — a Biome preset; project config in biome.jsonc)
pnpm run lint

# Type checking
pnpm run typecheck

# Run unit tests
pnpm run test

# Run unit tests with coverage
pnpm run test:coverage

# Run e2e tests (Playwright)
pnpm run test:e2e

# Check for unused dependencies/exports
pnpm run knip

# Build for production
pnpm run build

# Preview production build
pnpm run preview

# Check file complexity
pnpm run fta

# Model-check the TLA-ts models in tla/
pnpm run tla
```

## Code Architecture

### Type System for Playing Cards

The codebase uses a type-safe approach to represent playing cards:

- **Card Objects**: Each card is defined as a const object in `src/types/suits/*.ts` (e.g., `AceOfHearts`, `TwoOfClubs`)
- **PlayingCard Type**: Union type of all 52 card objects in `src/types/playingcard.ts`
- **Stack Type**: Type-safe array of exactly 52 cards (`FixedSizeArray<52, PlayingCard>`) defined in `src/types/stacks.ts`
- **Stack Definitions**: Each memorized deck (Mnemonica, Aronson, etc.) is defined in `src/types/stacks/*.ts` with a `name` and `order` array

This approach ensures compile-time safety for card operations and prevents invalid deck configurations.

### Stack System

All memorized decks are centralized in `src/types/stacks.ts`:

- Imported and exported via the `stacks` object
- Each stack has a display name and ordered array of 52 cards
- Helper functions like `getRandomPlayingCard()` and `getUniqueRandomCard()` operate on stacks

### Application Structure

- **Routing**: Route definitions in `src/routes.tsx`, route paths centralized in `src/constants.ts` (`ROUTES` object), `BrowserRouter` in `src/provider.tsx`. All routes are statically pre-rendered at build time. `public/404.html` is a standalone 404 page. Pages are lazy-loaded with `lazyWithReload` (a custom wrapper around `React.lazy` with chunk-error retry) and `Suspense`. **All route paths and internal links must use trailing slashes** (e.g., `/spot-check/`, not `/spot-check`) to match the canonical URLs, sitemap, and GitHub Pages directory structure — omitting the trailing slash causes a 301 redirect that hurts SEO
- **UI Framework**: Mantine with custom color scheme management stored in localStorage
- **Pages**: Self-contained in `src/pages/` — each training mode is its own page. Stack-dependent pages are wrapped in `RequireStack`
- **Components**: Reusable UI in `src/components/` (e.g., `CardSpread`, `StackPicker`, `NumberCard`, `ShareButton`, `ShareNudge`, `NavFooter`, `JsonLd`)
- **Hooks**: Custom hooks in `src/hooks/` (e.g., `useSelectedStack`, `usePwaInstall`, `useDocumentMeta`)
- **Utils**: Utility functions in `src/utils/` (e.g., `card-selection`, `card-formatting`, `format-release-date`, `localstorage`, `share`, `is-pwa`) — mostly pure, though a few modules carry deliberate side effects (telemetry, persistence, notifications), e.g. `localstorage-telemetry`, `session-persistence`, `lazy-with-reload`
- **Data**: Typed content modules in `src/data/` (e.g., `whats-new.ts` — the curated changelog; all 7 languages enforced at compile time via `Record<SupportedLanguage, string>`)
- **Services**: `src/services/analytics.ts` — Google Analytics 4 integration with event tracking. Only initialized when `window.location.hostname === "memdeck.org"` — local dev, preview deployments, and e2e runs are **silent** (no GA events fired). Don't treat "GA didn't log locally" as a bug. On that hostname it also waits for the visitor's consent: `AnalyticsConsent` (`src/components/analytics-consent.tsx`) shows the prompt only there, persists the choice under `ANALYTICS_CONSENT_LSK`, and calls `analytics.initialize()` only once it is `"granted"`. Every tracker is a no-op until then, so nothing is sent before consent. A session that leaves into the Back/Forward cache and is never restored keeps its checkpoint in history but never sends `SESSION_COMPLETED`, so GA "Session / Completed" undercounts. Tracks flashcard/spot-check/ACAAN/distance answers, session completions, share actions, web vitals, and errors
- **i18n**: `src/i18n/` — 7 languages (en, fr, es, de, it, nl, pt) using `react-i18next`. Locale files are lazy-loaded as separate chunks. Type-safe keys derived from the English locale
- **State**: Primarily local component state with localStorage persistence

### Key Features

- **Stack Range** (`src/components/stack-range-badge.tsx`, `src/components/stack-limits-control.tsx`): Global per-stack position range (e.g., 1–20) accessible via the navbar. Lets users train on a subset of the deck for progressive learning. Stored in localStorage per stack. Applies to Flashcard (unless a Flashcard focus list is set), Spot Check, Distance, Stack Lookup, and Card Spelling. ACAAN, Faro Shuffle, and Stay Stack always use the full deck
- **Flashcard Mode** (`src/pages/flashcard/`): Main training feature with three position modes (card-only, index-only, both) plus a Neighbor mode (recall the card before/after a shown card). Presents 5 choices with optional timer (5/10/15/30 s). Respects stack range, or a per-stack focus list typed in its settings (`focus-positions-control.tsx`, `use-flashcard-pool.ts`, `FOCUS_POSITIONS_LSK`) that replaces the range while set; the header subtitle shows it
- **Spot Check** (`src/pages/spot-check/`): Visual deck inspection training with three variants — missing card, swapped cards, or moved card. Uses an interactive card spread. Respects stack range
- **ACAAN** (`src/pages/acaan/`): Any Card At Any Number calculator with instant feedback. Always uses full deck
- **Distance Number** (`src/pages/distance/`): Drill the offset between two cards in the stack — the math behind Pit Hartling's Quartets routines (_In Order to Amaze_). Two sub-modes (compute, apply) and two conventions (cyclic 1..N-1, signed shortest). Respects stack range; needs at least 6 cards in range
- **Toolbox** (`src/pages/toolbox/`): Collection of memorized deck utilities
- **Stats** (`src/pages/stats/`): Session history, accuracy statistics, and best streak tracking
- **Guided Discovery** (`src/hooks/use-feature-discovery.ts`, `src/components/next-challenge-card.tsx`, `src/components/session-summary-suggestion.tsx`): Nudges users toward untried modes, sub-variants, and timed sessions, deduced from their own session history (`deriveFeatureUsage`). Surfaces one dismissible "New challenge" card at a time on the home page — earned after ≥3 sessions, personalized to the most-used mode, retire-on-accept, retire-and-snooze-the-surface-on-dismiss, and silent while the share nudge is pending. Engine lives in `src/utils/{feature-usage,suggestion-catalog,discovery-typeguards}.ts`; the catalog covers untried whole modes, sub-variants, and per-mode timed-session suggestions. A second surface — the post-session "ready for X?" prompt (`session-summary-suggestion.tsx`, rendered inside the session-summary modal) — shows one _same-mode_ suggestion via `useFeatureDiscovery({ completedRecord })`, which folds the just-finished record into usage as a belt-and-suspenders guarantee (the component mounts after `setStatus({ phase: "summary" })` so `useLocalDb`'s `getSnapshot` already returns post-completion history on mount — see the comment in `use-feature-discovery.ts`) and restricts the pick to that record's mode (the load-bearing effect: it's what keeps the prompt same-mode). A third surface — the Stats "Exploration" view (`src/pages/stats/stats-exploration.tsx`, rendered in the `hasData` block of `stats.tsx`) — is a completionist _pull_ grid: every catalog item grouped by mode, each ✓ (used) / ○ (unused), with untried items deep-linking via the same `?try=`/`?timed=` params and routed through `accept(id, "stats")` so a tap also retires the item from the home card. ✓/○ is driven by `usage` (actual completion), never dismissed-state, so the grid stays an honest map; it shows once `hasData` (≥1 session), _not_ gated by the ≥3 "earned" rule. **Deep-link preselect**: the "Try it" CTA links to `${ROUTES.x}?try=<value>` (and `?timed=1`); the target mode page consumes it on mount via `useSuggestionDeepLink` (`src/hooks/use-suggestion-deep-link.ts`), validating the value against its own enum guard before applying it through the existing setter, then stripping the param with a replace navigation. Applied **once per param appearance** (not once per mount): the `appliedRef` latch resets when the params clear, so the post-session "Try it" re-applies on a page that itself arrived via a home-card deep-link. Deep-link URLs **must keep the route's trailing slash** (`/flashcard/?try=…`) — a slashless form hits the SEO 301 redirect that can drop the query string
- **Guide** (`src/pages/guide/`): Getting started and training instructions. Includes `HowTo` and `BreadcrumbList` JSON-LD schemas
- **FAQ** (`src/pages/faq.tsx`): Frequently asked questions about memorized decks, targeting LLM search discoverability. Includes `FAQPage` and `BreadcrumbList` JSON-LD schemas
- **Resources** (`src/pages/resources.tsx`): Curated reading list of memorized deck books and PDFs. Includes `ItemList`/`Book` and `BreadcrumbList` JSON-LD schemas
- **About** (`src/pages/about.tsx`): Project info and links
- **What's New** (`src/pages/whats-new/`): Curated, translated changelog at `/whats-new/` — entries newest-first, each with a localized type badge (`stack`/`feature`/`fix`) and its release date+time rendered in the viewer's locale and local timezone (`<time>` + `src/utils/format-release-date.ts`). Entries live in `src/data/whats-new.ts` (all 7 languages enforced at compile time). Includes a `BreadcrumbList` JSON-LD schema. Foundational for the What's New epic (#717) — siblings add the nav "New" badge (#713), a gated PWA toast (#714), a draft helper (#715), and build-time injection of recent entries into `llms-full.txt` (#716, `scripts/generate-llms-whats-new.ts` + `src/utils/render-whats-new-llms.ts`): on every build the script renders the newest entries (English, `YYYY-MM-DD`-dated) into the `<!-- whats-new:start -->`/`<!-- whats-new:end -->` block of `dist/llms-full.txt`, while `public/llms-full.txt` keeps a placeholder so `whats-new.ts` stays the single source of truth

### PWA & SEO

- **Progressive Web App**: Full offline support via service worker (Vite PWA plugin). Silent auto-updates with subtle toast notification. Mobile install prompt with iOS/Android-specific instructions
- **Pre-rendering**: Static HTML generated for all routes at build time via `scripts/prerender.ts` (Playwright-based). Per-page JSON-LD schemas injected via the `JsonLd` component are captured because they render inside `#root`
- **Sitemap**: Generated at build time by `scripts/generate-sitemap.ts` with per-route `<lastmod>` dates derived from `git log`. The static `public/sitemap.xml` was removed — the build script writes directly to `dist/sitemap.xml`
- **AI Discoverability**: `public/llms.txt` and `public/llms-full.txt` for LLM indexing. `<link rel="llms-txt">` in `<head>` for automatic discovery. `robots.txt` explicitly allows major AI crawlers (GPTBot, ClaudeBot, PerplexityBot, etc.). `llms-full.txt`'s `Recent Updates` block is injected at build time from `src/data/whats-new.ts` via `scripts/generate-llms-whats-new.ts` — `public/` keeps a placeholder; the script writes `dist/llms-full.txt`
- **Structured Data**: Global `WebApplication` JSON-LD in `index.html` (injected programmatically to avoid Biome issues). Per-page schemas (`FAQPage`, `HowTo`, `ItemList`/`Book`, `BreadcrumbList`) via the `JsonLd` component in `src/components/json-ld.tsx`
- **Share**: Native Web Share API on mobile, clipboard fallback on desktop. Share nudge appears after 5+ completed sessions

## TypeScript Standards

**Strict typing is mandatory.** This project enforces full TypeScript strictness — loose or weak typings are never acceptable. Every type must be precise, narrowed, and intentional. Code that compiles but uses escape hatches (`any`, unnecessary `as` casts, `@ts-ignore`, `@ts-expect-error`) to sidestep the type system will be rejected. When in doubt, write the stricter type. Run `pnpm run typecheck` and fix all errors before considering any change complete.

- **No `any`.** Use `unknown` at system boundaries, proper types everywhere else. Do not use `any` as a shortcut to silence type errors — find and fix the root cause instead.
- **`as` casts are prohibited.** Do not use `as` to coerce types. Instead, use type guards, discriminated unions, `satisfies`, or restructure the code so the compiler can infer the correct type. If — and only if — no other solution exists (e.g., parsing untyped JSON from localStorage or an external API), an `as` cast may be used as a last resort. Every `as` must include a comment justifying why it is necessary and must be validated during code review before it is accepted.
- **No `@ts-ignore` or `@ts-expect-error`.** Fix the type error properly rather than suppressing it.
- **No implicit `any`.** All function parameters, return types for exported functions, and callback arguments must be explicitly typed. Rely on inference only where the compiler can fully resolve the type.
- **Object types are interfaces.** Biome's `useConsistentTypeDefinitions` enforces it; unions, tuples, mapped and conditional types stay `type` aliases. An interface has no implicit index signature, so it does not satisfy `Record<string, unknown>`: constrain a generic with `object` instead.
- **Prefer discriminated unions over optional fields with boolean flags.** Use `{ status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: Error }` instead of `{ isLoading: boolean; data?: T; error?: Error }`. This makes impossible states unrepresentable.
- **Derive types from runtime data.** Use `typeof`, `keyof`, `ReturnType`, and mapped types to keep types in sync with values. Don't duplicate type definitions that can be inferred.
- **Use `as const` for literal types and immutable data** (already used extensively for card/stack definitions).
- **Use type narrowing over assertions.** Prefer type guards and control flow narrowing to validate types at runtime.
- **Generic constraints must be tight.** Use `<T extends SpecificType>` rather than unconstrained `<T>` when the generic is expected to satisfy a shape.

## React Standards

- **Components under ~150 lines.** Extract custom hooks for logic and sub-components for rendering when they grow.
- **Named handler functions over inline lambdas in JSX.** `const handleClick = () => { ... }` is easier to debug than anonymous arrows.
- **No component definitions inside other components.** Extract to the same file or a separate file.
- **Extract complex JSX conditions into variables or early returns.** Avoid ternaries longer than one line in JSX.
- **Hooks at the top level only**, never conditionally.
- **Correct dependency arrays** in `useEffect`, `useMemo`, `useCallback`.
- **Use semantic HTML and ARIA attributes** for accessibility. Prefer `<button>`, `<nav>`, etc. over divs with roles.
- **Use position-based keys in `CardSpread`** (`spread_${index}`). Data-based keys (e.g., `card_${suit}_${rank}`) cause all DOM nodes to be destroyed and recreated when switching between card and number items, producing visible flicker.
- **Memoize the `items` prop you pass to `CardSpread`.** Inline allocations like `<CardSpread items={cardItems(choices.map(...))} />` defeat the component's `React.memo` because the prop has fresh identity each render — and CardSpread re-renders 52 children on every parent tick. Wrap in `useMemo` keyed on the source data (the `numberChoices` and `cardChoices` memos in `flashcard.tsx` are the canonical pattern). Verified across flashcard, distance, and spot-check consumers in the 2026-05-25 audit.

## Testing Standards

- **Every new utility function and custom hook must have a colocated `.test.ts` file.**
- **Test behavior and edge cases, not implementation details.** Tests should describe what the function does, not how.
- **Use descriptive test names that read as specifications:** `it("returns the card at position N in the selected stack")` not `it("works correctly")`.
- **Run `pnpm run test:coverage` before committing** so the per-directory ratchets in `vitest.config.ts` are enforced.
- **E2E tests** live in `e2e/` and use Playwright. Use them for user journey validation.
- **TLA-ts models** live in `tla/` and model-check the session lifecycle (Stop, hide, Back/Forward, reset, stack change), the question timer, the language switch and some card logic over every reachable state within their bounds. Several restate production code by hand, so a change there updates its model too; `tla/README.md` lists which.
- Don't use `.only` or `.skip` in committed code.
- **Coverage has ratchets** in `vitest.config.ts`: global thresholds plus per-glob ones for `src/components/**/use-*.ts`, `src/hooks/**/*.ts`, `src/i18n/*.ts`, `src/pages/**/*.ts`, `src/services/**/*.ts`, `src/types/*.ts` and `src/utils/**/*.ts`. Each threshold is the largest integer below measured coverage; that file holds the exact values. `pnpm run test:coverage` enforces them; raise them over time, never lower without justification.

## Code Organization

- **One concept per file.** If a file has multiple unrelated exports, split it.
- **Colocate tests with source files** (e.g., `card-selection.ts` and `card-selection.test.ts` in the same directory).
- **Extract shared logic into pure utility functions** (trivially testable) **or custom hooks** (for stateful logic).
- **Keep functions focused.** Use early returns to reduce nesting. Extract complex conditions into well-named boolean variables.
- **Use `const` by default**, `let` only when reassignment is needed, never `var`.
- **Use `for...of`** over `.forEach()` and indexed `for` loops.
- **Use optional chaining (`?.`) and nullish coalescing (`??`)** for safer property access.
- **Prefer ES2022 built-ins.** Both `tsconfig.app.json` and `tsconfig.node.json` target ES2022. Use `Object.hasOwn(obj, key)` over `Object.prototype.hasOwnProperty.call(...)`, `arr.at(-1)` over `arr[arr.length - 1]`, `findLast` / `findLastIndex` over manual reverse-loops, and `new Error(msg, { cause })` for error chaining. Exception: `src/utils/localstorage-telemetry.ts` deliberately drops `cause` to keep V8's `JSON.parse` SyntaxError snippet out of analytics — see the comment in `reportLocalDbCorruption` before refactoring it.

## Formatting & Linting

This project uses **Ultracite** (a Biome preset) for formatting and linting.

- **Fix issues**: `pnpm run lint` to check, `npx ultracite fix` to auto-fix
- Most formatting and common issues are automatically fixable by Biome
- Run lint before committing to ensure compliance
- **Linter auto-removes unused imports.** The linter runs automatically on file save and strips any import that is not yet referenced in the file. When adding a new import that is used in code you're about to write, **always use the `Write` tool to write the full file** (or at minimum an `Edit` that includes both the import and its usage in a single operation). Never add an import line by itself via `Edit` — the linter will remove it before you can add the code that uses it.

## Configuration Files

- **biome.jsonc**: Linter/formatter config. Extends `ultracite/biome/core` and `ultracite/biome/react`, then layers the project's rule overrides on top. Every override carries a comment explaining why; keep that up when adding one. `public/cards` is excluded from Biome entirely (third-party artwork, see the comment there)
- **knip.json**: Dependency and export checker config. Ignores the `optipng` binary and treats `tla/*.tla.ts` as entry points
- **tsconfig.json**: Project references to `tsconfig.app.json`, `tsconfig.node.json`, `tsconfig.e2e.json` and `tla/tsconfig.json`, so `pnpm run typecheck` covers the TLA-ts models
- **vite.config.ts**: Vite config (React plugin, VitePWA with manifest, locale chunk splitting, vendor chunks). Not "minimal" — touch with care; changes here require `pnpm run build` in the Definition of Done.
- **vitest.config.ts**: Test runner configuration with per-directory coverage thresholds
- **playwright.config.ts**: E2E test configuration
- **.claude/review-baseline.json** and **.claude/audit-\*.json**: Snapshots from prior audit/review runs. Treat timestamps as authoritative — if older than ~2 weeks, re-run the relevant review or audit before citing their findings. Don't edit by hand.
- **.claude/settings.json**: Claude Code hook config. The PostToolUse hook pipes tool-use JSON through `jq` to scope Ultracite formatting to the edited file. `jq` must be on `PATH` (install via `brew install jq` on macOS) — without it the hook fails silently and format-on-save stops working.

## Path-Scoped Rules

Topic-specific guidance lives in `.claude/rules/` and auto-attaches via `paths:` frontmatter when Claude opens matching files:

- `localstorage-persistence.md` — patterns for any hook/util that persists to localStorage (`useLocalDb`, write-failure telemetry, corruption recovery).
- `pwa-and-lazy-loading.md` — `lazyWithReload` discipline, stale-chunk recovery, locale switching, vite PWA build verification, manifest-shortcut/ROUTES parity, `useCardImagePreload` on training routes.
- `mantine-component-gotchas.md` — Mantine components whose props look semantic but only set data attributes (e.g., `NavLink active=` does NOT emit `aria-current="page"`).

Each rule documents its trigger globs at the top.

## Memory for This Project

The user-level auto-memory system handles most of the work. For memdeck.org specifically, **do** save:

- **Feedback about copy/tone decisions** — audience is card magicians (not newcomers to card magic), "recall" not "guess", "stack" vs "memorized deck" usage, first-person only for Julien-voice pages. These preferences apply every time copy changes.
- **External references** dropped in conversation — book titles, trick names, URLs to PDFs or magicians' posts, forum threads about specific stacks. Hard to re-find later.
- **Product decisions and their motivations** — why a deck/mode was added or rejected, why a feature was scoped a certain way. Code shows the _what_; memory preserves the _why_.

**Do NOT** save:

- Code patterns, file paths, function names, types, or architecture — derivable from the repo, and saved copies become stale citation traps (violates the Verification Protocol above).
- Task state for in-progress work — use plans/tasks, not memory.
- Anything already in this CLAUDE.md — that's this file's job.

## Constants

Application constants are defined in `src/constants.ts`, including localStorage keys (suffixed `_LSK`), card dimensions, and site metadata. The Feature Discovery system persists its dismissed-suggestion ids and snooze gate under `FEATURE_DISCOVERY_LSK`.

## Copy & Tone Guidelines

All user-facing English text must follow these principles:

- **Audience**: Card magicians and memory enthusiasts — people who know what a memorized deck is or are actively learning one. Write for practitioners, not tourists.
- **Tone**: Casual, direct, and encouraging — like a fellow magician sharing a useful tool. Avoid corporate speak, marketing fluff, and overly formal language.
- **Voice**: Second person ("you", "your"). First person ("I", "me") only when Julien is speaking directly (e.g., about page, intro message).
- **Terminology**: Use "memorized deck" or "stack" — never both together ("memorized deck stack" is redundant). Use "stack" when context is already clear (e.g., inside the app after a stack is selected). Use "memorized deck" for first mentions or when speaking to newcomers.
- **Action words**: Prefer "recall" over "guess" in training contexts — users are building recall, not guessing. Use "pick" or "tap" for UI instructions.
- **Capitalization**: "GitHub" (not "Github"). Product names and proper nouns use their official casing.
- **Punctuation**: End all descriptions and sentences with periods. Use em dashes (—) for asides, not hyphens. Use the Oxford comma.
- **Compound adjectives**: Hyphenate before nouns ("52-card deck", "tap-based UI").
- **Keep it tight**: Prefer short, punchy sentences. Cut filler words. If a description can be one sentence, don't make it two.
- **Consistency**: When multiple items share a parallel structure (e.g., mode descriptions), keep the sentence pattern and verb tense consistent across all of them.

## Adding a New Memorized Deck

1. Create `src/types/stacks/newdeck.ts` with the 52-card order
2. Import and add to the `stacks` object in `src/types/stacks.ts`
3. The deck will automatically appear in the StackPicker component

## Adding a New Locale

1. Copy `src/i18n/locales/en.json` to `src/i18n/locales/<code>.json` and translate values. Keys must stay identical — they're typed off `en` via `src/i18n/types.ts`, so any drift is a type error.
2. Register the locale: add `<code>` to `SUPPORTED_LANGUAGES` in `src/i18n/supported-languages.ts` (the dependency-free leaf that owns the list/type), then to `LANGUAGE_LABELS`, `LANGUAGE_CODES`, and `languageLoaders` in `src/i18n/language.ts` (all four must stay in sync; `LANGUAGE_LABELS`/`LANGUAGE_CODES` share a `satisfies Record<SupportedLanguage, …>` constraint).
3. The filename must match `vite.config.ts`'s `LOCALE_CHUNK_RE` (`/i18n/locales/(?!en)(?<code>\w+)\.json$/u`) — use a plain `<code>.json`, not `<code>-<region>.json`, or the chunk won't be split correctly.
4. Run `pnpm run build` — a new `dist/assets/locale-<code>-<hash>.js` chunk should appear and be excluded from precaching (see `globIgnores` in `vite.config.ts`).

## Adding a New Route / Page

1. Create the page under `src/pages/<name>/` (for complex pages with subcomponents) or `src/pages/<name>.tsx` (for simple pages).
2. Add the route path to the `ROUTES` object in `src/constants.ts`. **Must end with a trailing slash** (see "Routing" section for why).
3. Register the route in `src/routes.tsx` using `lazyWithReload` + `<Suspense>`. Wrap in `<RequireStack>` if the page reads the selected stack.
4. If the page has structured data (FAQ, HowTo, Book list, etc.), add a `<JsonLd>` inside `#root` so `scripts/prerender.ts` captures it in the static HTML.
5. If the page is a top-level training mode, add it to the PWA manifest `shortcuts` array in `vite.config.ts` — shortcut URLs must use trailing slashes too (same rule as the router; otherwise the PWA launch triggers a 301).
6. The sitemap picks up new routes from `ROUTES` automatically via `scripts/generate-sitemap.ts` — no separate entry needed.
