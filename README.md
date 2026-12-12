# PR Review Agent

Paste a public GitHub pull request and get a structured code review: a summary, a risk level, and findings sorted into **bugs, security, missing tests, performance and style**. Each finding links to its file and line. Built with Next.js, the Vercel AI SDK and Claude. It ships with an eval set, so the accuracy numbers are measured, not claimed.

**Live demo:** _add your Vercel URL here_

<!-- Add a screenshot: ![screenshot](docs/screenshot.png) -->

## Why

Code review is where bugs are cheapest to catch, but reviewers skim, and big diffs get rubber-stamped. Many AI reviewers try to act as full coding agents and end up noisy. This project does one narrow job: **read a diff and flag problems worth blocking a merge for**. It aims for few, high-confidence findings over many speculative ones.

## How it works

```
 PR URL ──► /api/pr ──────► GitHub API ──► PR metadata + files      (header renders immediately)
              │
 PR URL ──► /api/review ──► prepareDiff ──► Claude (structured output) ──► streamed JSON ──► UI
                              │                    │
                 filter, annotate, budget     Zod ReviewSchema
```

1. **Parse**: accepts `https://github.com/o/r/pull/1`, `o/r#1`, `.../pull/1/files` and similar ([`lib/parse-pr-url.ts`](lib/parse-pr-url.ts)).
2. **Fetch**: gets PR metadata and changed files (with patches) from the GitHub REST API. Results are cached in memory for 10 minutes, so the two routes share one fetch ([`lib/github.ts`](lib/github.ts)).
3. **Prepare the diff** ([`lib/diff.ts`](lib/diff.ts)). This step has the biggest effect on quality:
   - Drops lockfiles, generated/minified files, binaries and deleted files.
   - **Prefixes every line with its new-file line number**, so the model cites real lines instead of guessing.
   - Fits the diff into a ~60k-character budget. Source files go in first, then tests, config and docs. Within a tier, larger changes go first. Anything truncated or dropped is reported to the model ("don't speculate about files you can't see") and to the user ("3 files not reviewed").
4. **Review**: one Claude call with a narrow system prompt ([`lib/prompt.ts`](lib/prompt.ts)) and a Zod schema passed as structured output ([`lib/schema.ts`](lib/schema.ts)). The response streams to the browser and is parsed incrementally with `useObject`, so findings appear as they're generated.
5. **Display**: findings grouped by file, most severe first, with category filters. Low-confidence findings are dimmed. Line numbers deep-link into GitHub's "Files changed" view.

### Finding schema

```ts
{
  summary: string,
  riskLevel: "low" | "medium" | "high",
  findings: Array<{
    category: "bug" | "security" | "missing-tests" | "performance" | "style",
    severity: "critical" | "high" | "medium" | "low",
    file: string,
    line: number | null,
    title: string,
    explanation: string,
    suggestion: string | null,
    confidence: number // 0–1
  }>
}
```

## Design decisions

- **Single pass, no tools.** The agent sees only the diff and the PR description. A tool-using agent that browses the repo could catch more, but it would be slower, cost more and fail in more ways. For a reviewer, the diff is the right first boundary.
- **Structured output over free text.** A schema makes findings consistent, filterable and *scorable*. Without it there's no eval.
- **The prompt asks for restraint.** It says an empty findings list is a good answer, bans praise and linter-level nits, and asks the model to report or skip uncertain issues with an honest confidence. Noise is the main reason developers ignore AI reviewers.
- **Two routes instead of one.** `/api/pr` returns metadata quickly, so the header and file coverage render before the model starts. `/api/review` streams the review. The in-memory cache keeps this to a single set of GitHub calls.
- **`temperature: 0`** keeps runs as repeatable as possible for evals and for shared links.

## Evaluation

[`evals/`](evals) holds the test set and a runner:

- **Synthetic cases** ([`evals/synthetic/`](evals/synthetic)): realistic small PRs with one planted defect each, such as SQL injection, path traversal, a missing auth check, N+1 queries, an off-by-one, a floating promise, `Array.sort` mutating its input, and untested pricing logic. They also include a clean PR to measure false positives. The ground truth is exact.
- **Real PRs**: 6 merged PRs from ky, cobra, requests, chi, testify and click, where a later fix or revert documents the defect (linked in each case's `evidence`). There are also 3 clean merged PRs from werkzeug, gin and cobra with no later fix. These are cached in `evals/fixtures/` so runs are reproducible.

In total: **18 cases**, 14 with a known defect and 4 clean. A unit test checks that every expected line number points at an added line in its diff.

Each expected issue lists the file, the allowed categories, a line number and keywords. A finding **matches** if it names the same file and an allowed category, and either mentions a keyword or lands within ±3 lines. The runner reports:

| Metric | Meaning |
| --- | --- |
| Recall | Share of expected issues found |
| Fully caught | Buggy PRs where every expected issue was found |
| Strict precision | Share of findings that match an expected issue (undercounts: valid extra findings count against it) |
| Clean-PR false positives | Clean PRs that got a medium-or-higher finding |

```bash
npm run eval                         # all cases, writes evals/results.md
npm run eval -- --only syn-n-plus-one
npm run eval -- --refresh            # re-download GitHub fixtures
```

**Latest results:** see [`evals/results.md`](evals/results.md).

<!-- RESULTS:START -->
_Run `npm run eval` and paste the summary table here._
<!-- RESULTS:END -->

## Running locally

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY; GITHUB_TOKEN optional
npm run dev                  # http://localhost:3000
npm test                     # unit tests (parser, diff prep, scoring, eval data integrity)
```

Share a review by link: `http://localhost:3000/?pr=owner/repo%23123`.

### Deploying to Vercel

Import the repo and set `ANTHROPIC_API_KEY` (and ideally `GITHUB_TOKEN`). The review route sets `maxDuration = 120`.

## Limitations

- **Diff-only context.** The agent can't see code outside the changed hunks, so bugs that depend on callers, types or config elsewhere are out of reach. The prompt tells the model to say so instead of guessing.
- **Large PRs are partly reviewed.** Past the ~60k-character budget, lower-priority files are dropped (and listed). GitHub also omits patches for very large files.
- **Public repos only**, with no auth. Unauthenticated GitHub access allows 60 requests/hour per server IP; set `GITHUB_TOKEN` for 5,000.
- **Small eval set.** 18 cases show trends, not statistically tight numbers. Keyword matching can miss a correct finding that uses different wording.
- **Self-reported confidence** isn't calibrated. It's useful for ordering, not as a probability.

## What I'd improve next

- **Repo context on demand**: give the model tools to read the full file or grep the repo when a finding depends on unseen code.
- **Multi-pass review**: per-file passes for large PRs, then a dedupe and ranking pass.
- **LLM-as-judge scoring** in evals, to credit correct findings worded differently from the keywords, plus a larger set mined from revert commits.
- **Post as inline GitHub review comments** through a GitHub App.
- **Persistence** (Supabase) for review history and shareable permalinks without re-running the model.
