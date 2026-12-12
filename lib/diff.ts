import type { PRFile } from "./github";

export type SkipReason = "lockfile" | "generated" | "binary" | "deleted" | "budget";

export interface PreparedDiff {
  /** Annotated diff text ready for the prompt. */
  text: string;
  reviewed: string[];
  truncated: string[];
  skipped: { file: string; reason: SkipReason }[];
}

export const DEFAULT_BUDGET = 60_000; // characters of diff sent to the model
const MIN_TRUNCATED_CHUNK = 4_000;

const LOCKFILES = new Set([
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "bun.lock",
  "Cargo.lock",
  "Gemfile.lock",
  "poetry.lock",
  "uv.lock",
  "composer.lock",
  "go.sum",
  "Pipfile.lock",
  "flake.lock",
]);

const GENERATED_RE = [
  /\.min\.(js|css)$/,
  /\.map$/,
  /(^|\/)(dist|build|vendor|node_modules|__generated__|generated)\//,
  /\.(pb|pb2|g)\.(go|py|dart|cs)$/,
  /_pb2\.py$/,
  /\.snap$/,
  /\.svg$/,
];

const TEST_RE = /(^|\/)(tests?|__tests__|spec)\/|[._-](test|spec)\.[a-z]+$|_test\.go$|(^|\/)test_[^/]+\.py$/i;
const DOC_RE = /\.(md|mdx|rst|txt|adoc)$|(^|\/)(docs?|LICENSE|CHANGELOG)/i;
const CONFIG_RE = /\.(json|ya?ml|toml|ini|cfg|lock|xml)$|(^|\/)\.[^/]+$/i;

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function skipReason(file: PRFile): SkipReason | null {
  if (LOCKFILES.has(basename(file.filename))) return "lockfile";
  if (GENERATED_RE.some((re) => re.test(file.filename))) return "generated";
  if (file.status === "removed") return "deleted";
  if (!file.patch) return "binary"; // GitHub omits patches for binaries and huge diffs
  return null;
}

/** Lower tier = reviewed first when the diff doesn't fit in the budget. */
export function fileTier(filename: string): number {
  if (TEST_RE.test(filename)) return 1;
  if (DOC_RE.test(filename)) return 3;
  if (CONFIG_RE.test(filename)) return 2;
  return 0;
}

/**
 * Prefix each diff line with its new-file line number so the model can cite
 * exact lines. Removed lines get no number (they don't exist in the new file).
 *
 *   @@ -10,3 +10,4 @@
 *     10   unchanged
 *     11 + added
 *        - removed
 */
export function annotatePatch(patch: string): string {
  const out: string[] = [];
  let n = 0;
  for (const line of patch.split("\n")) {
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      n = Number(hunk[1]);
      out.push(line);
    } else if (line.startsWith("+")) {
      out.push(`${String(n++).padStart(5)} + ${line.slice(1)}`);
    } else if (line.startsWith("-")) {
      out.push(`${"".padStart(5)} - ${line.slice(1)}`);
    } else if (line.startsWith("\\")) {
      out.push(`${"".padStart(5)}   ${line}`);
    } else {
      out.push(`${String(n++).padStart(5)}   ${line.slice(1)}`);
    }
  }
  return out.join("\n");
}

function fileBlock(file: PRFile, body: string) {
  return `=== ${file.filename} (${file.status}, +${file.additions} -${file.deletions}) ===\n${body}\n`;
}

export function prepareDiff(files: PRFile[], budget = DEFAULT_BUDGET): PreparedDiff {
  const skipped: PreparedDiff["skipped"] = [];
  const candidates: { file: PRFile; index: number; block: string }[] = [];

  files.forEach((file, index) => {
    const reason = skipReason(file);
    if (reason) skipped.push({ file: file.filename, reason });
    else candidates.push({ file, index, block: fileBlock(file, annotatePatch(file.patch!)) });
  });

  // Spend the budget on the most important files first: source, then tests,
  // then config, then docs; larger changes first within a tier.
  const ordered = [...candidates].sort(
    (a, b) =>
      fileTier(a.file.filename) - fileTier(b.file.filename) ||
      b.file.additions + b.file.deletions - (a.file.additions + a.file.deletions),
  );

  let remaining = budget;
  const included: { index: number; block: string; filename: string }[] = [];
  const truncated: string[] = [];

  for (const c of ordered) {
    if (c.block.length <= remaining) {
      included.push({ index: c.index, block: c.block, filename: c.file.filename });
      remaining -= c.block.length;
    } else if (remaining >= MIN_TRUNCATED_CHUNK) {
      const cut = c.block.slice(0, remaining - 100);
      const block = `${cut.slice(0, cut.lastIndexOf("\n"))}\n[... diff truncated ...]\n`;
      included.push({ index: c.index, block, filename: c.file.filename });
      truncated.push(c.file.filename);
      remaining = 0;
    } else {
      skipped.push({ file: c.file.filename, reason: "budget" });
    }
  }

  // Present files to the model in the PR's original order.
  included.sort((a, b) => a.index - b.index);
  return {
    text: included.map((i) => i.block).join("\n"),
    reviewed: included.map((i) => i.filename),
    truncated,
    skipped,
  };
}
