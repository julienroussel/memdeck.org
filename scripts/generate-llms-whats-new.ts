import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { WHATS_NEW_ENTRIES } = await import("../src/data/whats-new.ts");
const { renderWhatsNewForLlms } = await import(
  "../src/utils/render-whats-new-llms.ts"
);

const LIMIT = 10;
const START = "<!-- whats-new:start -->";
const END = "<!-- whats-new:end -->";

// Runs after `vite build` copies public/llms-full.txt into dist/; public/ keeps a
// placeholder so `src/data/whats-new.ts` stays the single source of truth.
const FILE = join(import.meta.dirname, "..", "dist", "llms-full.txt");

const original = readFileSync(FILE, "utf-8");
const startIdx = original.indexOf(START);
const endIdx = original.indexOf(END);

if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
  // Break the build rather than publish a stale changelog.
  process.stderr.write(
    "[generate-llms-whats-new] whats-new markers not found in dist/llms-full.txt\n"
  );
  process.exit(1);
}

const block = renderWhatsNewForLlms(WHATS_NEW_ENTRIES, LIMIT);

if (!block) {
  process.stderr.write(
    "[generate-llms-whats-new] rendered block is empty — refusing to publish\n"
  );
  process.exit(1);
}

const updated = `${original.slice(0, startIdx + START.length)}\n${block}\n${original.slice(endIdx)}`;

writeFileSync(FILE, updated);
console.log(
  `llms-full.txt: injected ${Math.min(LIMIT, WHATS_NEW_ENTRIES.length)} recent What's New entries`
);
