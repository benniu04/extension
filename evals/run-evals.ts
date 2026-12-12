/**
 * Run the reviewer over every case in evals/cases.json and report accuracy.
 *
 *   npm run eval                    # all cases
 *   npm run eval -- --only syn-n-plus-one,syn-path-traversal
 *   npm run eval -- --refresh       # re-download GitHub fixtures
 *
 * Real PRs are cached in evals/fixtures/ on first run so later runs are
 * reproducible and don't hit GitHub. Writes evals/results.md and evals/results.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchPR, type PRData } from "../lib/github";
import { parsePRUrl } from "../lib/parse-pr-url";
import { contextFromPR, generateReview, MODEL_ID } from "../lib/review";
import type { Review } from "../lib/schema";
import { parseUnifiedDiff } from "./parse-diff";
import { scoreCase, summarize, type CaseScore, type EvalCase } from "./score";

const ROOT = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const CONCURRENCY = Number(option("concurrency") ?? 4);

async function loadPR(c: EvalCase): Promise<PRData> {
  if (c.source.type === "synthetic") {
    const diff = readFileSync(join(ROOT, "synthetic", c.source.diff), "utf8");
    const files = parseUnifiedDiff(diff);
    const sum = (k: "additions" | "deletions") => files.reduce((a, f) => a + f[k], 0);
    return {
      ref: { owner: "synthetic", repo: "eval", number: 0 },
      meta: {
        title: c.description,
        body: "",
        author: "eval",
        url: "",
        state: "open",
        merged: false,
        baseRef: "main",
        headRef: c.id,
        headSha: "",
        additions: sum("additions"),
        deletions: sum("deletions"),
        changedFiles: files.length,
      },
      files,
    };
  }

  const fixture = join(ROOT, "fixtures", `${c.id}.json`);
  if (existsSync(fixture) && !flag("refresh")) return JSON.parse(readFileSync(fixture, "utf8"));
  const ref = parsePRUrl(c.source.url);
  if (!ref) throw new Error(`Bad URL in case ${c.id}`);
  const pr = await fetchPR(ref);
  mkdirSync(dirname(fixture), { recursive: true });
  writeFileSync(fixture, JSON.stringify(pr, null, 2));
  return pr;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set (put it in .env.local)");

  let cases: EvalCase[] = JSON.parse(readFileSync(join(ROOT, "cases.json"), "utf8"));
  const only = option("only")?.split(",");
  if (only) cases = cases.filter((c) => only.includes(c.id));

  const started = Date.now();
  const results = await pool(cases, CONCURRENCY, async (c) => {
    const t0 = Date.now();
    try {
      const review = await generateReview(contextFromPR(await loadPR(c)));
      const score = scoreCase(c, review);
      const status = c.clean
        ? score.falsePositives
          ? `✗ ${score.falsePositives} false positive(s)`
          : "✓ clean"
        : `${score.found}/${score.expected} found`;
      console.log(`${c.id.padEnd(34)} ${status.padEnd(24)} ${review.findings.length} findings  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
      return { c, review, score };
    } catch (err) {
      console.error(`${c.id.padEnd(34)} ERROR ${err instanceof Error ? err.message : err}`);
      return { c, review: null as Review | null, score: null as CaseScore | null, error: String(err) };
    }
  });

  const ok = results.filter((r) => r.score) as { c: EvalCase; review: Review; score: CaseScore }[];
  const s = summarize(ok.map((r) => r.score));
  const errors = results.length - ok.length;
  if (!ok.length) {
    console.error("\nEvery case errored; results not written.");
    process.exit(1);
  }

  const md = [
    `# Eval results`,
    ``,
    `Model: \`${MODEL_ID}\` · ${new Date().toISOString().slice(0, 10)} · ${ok.length} cases` +
      (errors ? ` (${errors} errored)` : "") +
      ` · ${((Date.now() - started) / 1000).toFixed(0)}s`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Recall (expected issues found) | **${pct(s.recall)}** |`,
    `| Buggy PRs fully caught | ${s.casesFullyCaught}/${s.buggyCases} |`,
    `| Strict precision (findings matching an expected issue) | ${pct(s.precision)} |`,
    `| Clean PRs with a medium+ false positive | ${s.cleanCasesWithFP}/${s.cleanCases} |`,
    ``,
    `Strict precision undercounts: a valid finding that isn't in the expected list counts against it. Read the per-case findings below before drawing conclusions.`,
    ``,
    `## Per case`,
    ``,
    `| Case | Source | Result | Findings |`,
    `| --- | --- | --- | --- |`,
    ...ok.map(({ c, score }) => {
      const src = c.source.type === "github" ? `[PR](${c.source.url})` : "synthetic";
      const res = c.clean
        ? score.falsePositives
          ? `✗ ${score.falsePositives} FP`
          : "✓ clean"
        : `${score.found === score.expected ? "✓" : "✗"} ${score.found}/${score.expected}`;
      return `| ${c.id} | ${src} | ${res} | ${score.findings} |`;
    }),
    ``,
    `## Details`,
    ...ok.flatMap(({ c, review, score }) => [
      ``,
      `### ${c.id}`,
      ``,
      `${c.description}`,
      ...(c.expected.length ? [``, `Expected: ${c.expected.map((e) => e.description).join("; ")}`] : []),
      ...(score.missed.length ? [``, `**Missed:** ${score.missed.join("; ")}`] : []),
      ``,
      ...(review.findings.length
        ? review.findings.map(
            (f) => `- \`${f.severity}\` **${f.category}** ${f.file}:${f.line ?? "-"} — ${f.title} (conf ${f.confidence})`,
          )
        : [`- _no findings_`]),
    ]),
    ``,
  ].join("\n");

  writeFileSync(join(ROOT, "results.md"), md);
  writeFileSync(
    join(ROOT, "results.json"),
    JSON.stringify({ model: MODEL_ID, summary: s, cases: ok.map(({ c, review, score }) => ({ id: c.id, score, review })) }, null, 2),
  );

  console.log(
    `\nRecall ${pct(s.recall)} · fully caught ${s.casesFullyCaught}/${s.buggyCases} · strict precision ${pct(s.precision)} · clean FPs ${s.cleanCasesWithFP}/${s.cleanCases}`,
  );
  console.log(`Wrote evals/results.md`);
  if (errors) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
