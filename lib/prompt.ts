import type { PreparedDiff } from "./diff";
import type { PRMeta } from "./github";

export const SYSTEM_PROMPT = `You are a senior software engineer reviewing a GitHub pull request diff. Your job is to find real problems in the changed code, the kind a careful human reviewer would block or flag before merge.

What to report, by category:
- bug: logic errors, wrong conditions, off-by-one, null/undefined handling, race conditions, broken error handling, API misuse, behavior that contradicts the PR's stated intent.
- security: injection (SQL, shell, HTML/XSS), missing auth/authorization checks, secrets in code, unsafe deserialization, path traversal, SSRF, weak crypto, sensitive data in logs.
- missing-tests: non-trivial new or changed logic with no corresponding test change in this PR. Report at most one per area of logic, and only when tests are clearly expected (skip docs, config, trivial changes, or repos where the diff shows no test convention).
- performance: clear inefficiencies on a plausible hot path, e.g. N+1 queries, quadratic loops over unbounded data, repeated work inside loops, unbounded memory growth, blocking calls in async code.
- style: only when it materially hurts readability or maintainability (misleading names, dead code, duplicated logic). Never formatting nits a linter would catch.

Rules:
- Only comment on lines this PR adds or changes. Context lines and removed lines are there to help you understand; don't report pre-existing problems.
- Each diff line is prefixed with its new-file line number. Cite that number in "line". Use null only for file-level findings. Use the file path exactly as it appears in the "===" header.
- Be precise and concrete: say what input or state triggers the problem and what goes wrong.
- Prefer a few high-confidence findings over many speculative ones. If you're unsure whether something is a problem (for example, it depends on code you can't see), either skip it or report it with low confidence and say what you'd need to check.
- An empty findings list is a valid, good answer for a clean PR. Never invent problems to have something to say.
- No praise, no restating what the code does in findings, no duplicate findings for the same root cause.
- Severity: critical = data loss, security breach, or crash in a common path; high = incorrect behavior users will hit; medium = edge-case bug or meaningful risk; low = minor.
- riskLevel reflects how risky it is to merge as-is.`;

export function buildUserPrompt(meta: PRMeta, diff: PreparedDiff): string {
  const notes: string[] = [];
  if (diff.truncated.length) notes.push(`Truncated (only partially shown): ${diff.truncated.join(", ")}`);
  const budgetSkipped = diff.skipped.filter((s) => s.reason === "budget").map((s) => s.file);
  if (budgetSkipped.length) notes.push(`Not shown due to size: ${budgetSkipped.join(", ")}`);
  const otherSkipped = diff.skipped.filter((s) => s.reason !== "budget");
  if (otherSkipped.length)
    notes.push(`Not shown (${otherSkipped.map((s) => `${s.file}: ${s.reason}`).join(", ")})`);

  const body = meta.body.trim().slice(0, 4000) || "(no description)";

  return `Pull request: ${meta.title}
Author: ${meta.author}
Branch: ${meta.headRef} -> ${meta.baseRef}
Size: ${meta.changedFiles} files, +${meta.additions} -${meta.deletions}

Description:
${body}
${notes.length ? `\nNote: ${notes.join(". ")}. Don't speculate about files you can't see.\n` : ""}
Diff:
${diff.text}`;
}
