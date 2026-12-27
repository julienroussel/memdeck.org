import type { WhatsNewType } from "../data/whats-new";

const PREFIX_RE = /^(?<type>feat|fix)(?:\([^)]*\))?!?:\s*/u;
// One or more, for doubled squash suffixes like `(#713) (#719)`.
const TRAILING_REFS_RE = /(?:\s*\(#\d+\))+\s*$/u;
// A full object name: SHA-1 (40 hex) or SHA-256 (64 hex).
const OBJECT_NAME_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/u;
const CONTROL_CHARS_RE = /\p{Cc}/gu;

// A commit subject can carry control characters, which a terminal would act on.
export const printable = (text: string): string =>
  text.replace(CONTROL_CHARS_RE, "\uFFFD");

interface DraftSubject {
  text: string;
  type: Exclude<WhatsNewType, "stack">;
}

// A raw candidate only: entries are still written by hand, decoupled from commits.
export const cleanCommitSubject = (subject: string): DraftSubject | null => {
  const match = subject.match(PREFIX_RE);
  if (!match) {
    return null;
  }
  const type = match.groups?.type === "feat" ? "feature" : "fix";
  const text = subject
    .slice(match[0].length)
    .replace(TRAILING_REFS_RE, "")
    .trim();
  if (!text) {
    return null;
  }
  return { text, type };
};

type DraftCandidate = DraftSubject & { hash: string; date: string };

interface LoggedCommit {
  hash: string;
  subject: string;
}

// A line that does not start with a full commit hash is ignored: `log.showSignature`
// prints the signature check on stdout, and its signer text can hold `|`.
export const selectDraftCandidates = (
  log: string,
  changelogCommits: ReadonlySet<string>
): {
  candidates: DraftCandidate[];
  alreadyLogged: LoggedCommit[];
  skipped: number;
} => {
  const candidates: DraftCandidate[] = [];
  const alreadyLogged: LoggedCommit[] = [];
  let skipped = 0;
  for (const line of log ? log.split("\n") : []) {
    // %H and %cI never contain `|`; rejoin the rest so a `|` in a subject can't corrupt the parse.
    const [hash, date, ...rest] = line.split("|");
    if (
      hash === undefined ||
      !OBJECT_NAME_RE.test(hash) ||
      date === undefined ||
      rest.length === 0
    ) {
      continue;
    }
    const subject = printable(rest.join("|"));
    if (changelogCommits.has(hash)) {
      alreadyLogged.push({ hash: hash.slice(0, 7), subject });
      continue;
    }
    const parsed = cleanCommitSubject(subject);
    if (!parsed) {
      skipped += 1;
      continue;
    }
    candidates.push({ date, hash: hash.slice(0, 7), ...parsed });
  }
  return { alreadyLogged, candidates, skipped };
};

const CHANGELOG_PATH = "src/data/whats-new.ts";
// An entry's `id: "<slug>",` line, as a POSIX regex for `git log -G`.
const ENTRY_ID_LINE = '^[[:space:]]*id: "';

/**
 * `releasedAt` goes to git as the instant `Date.parse` reads: git's own parser reads a date-only
 * value at the current time of day. `--since-as-filter` checks every commit's date, where
 * `--since` stops at the first older one. `--text --no-textconv` stop git from skipping the
 * changelog as binary or running a textconv filter on it.
 */
export const draftLogArgs = (
  releasedAt: string | undefined
): { candidates: string[]; changelog: string[] | null } => {
  const base = ["log", "--no-show-signature"];
  if (releasedAt === undefined) {
    return {
      candidates: [...base, "--format=%H|%cI|%s", "--max-count=40"],
      changelog: null,
    };
  }
  const since = Date.parse(releasedAt);
  if (Number.isNaN(since)) {
    throw new Error(
      `releasedAt is not a date: ${printable(JSON.stringify(releasedAt))}`
    );
  }
  const logWindow = `--since-as-filter=${new Date(since).toISOString()}`;
  return {
    candidates: [...base, "--format=%H|%cI|%s", logWindow],
    changelog: [
      ...base,
      "--format=%H",
      logWindow,
      "--text",
      "--no-textconv",
      "-G",
      ENTRY_ID_LINE,
      "--",
      CHANGELOG_PATH,
    ],
  };
};

// One second after the fork: the next draft's window then starts after every commit this draft
// offered, while PRs merged after the fork stay in it. A later date would hide them.
export const proposedReleasedAt = (forkCommitDate: string): string =>
  new Date(Date.parse(forkCommitDate) + 1000).toISOString();
