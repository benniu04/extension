import type { Category, Finding, Review } from "../lib/schema";

export interface ExpectedIssue {
  /** Any of these categories counts (e.g. an injection bug may be labeled bug or security). */
  categories: Category[];
  file: string;
  line: number | null;
  /** Lowercase words/phrases; a finding mentioning any of them (title/explanation/suggestion) matches. */
  keywords: string[];
  description: string;
}

export interface EvalCase {
  id: string;
  description: string;
  clean: boolean;
  source: { type: "github"; url: string } | { type: "synthetic"; diff: string };
  expected: ExpectedIssue[];
  evidence?: string;
}

export const LINE_TOLERANCE = 3;
/** On clean PRs, findings at or above this severity count as false positives. */
const FP_SEVERITIES = new Set(["critical", "high", "medium"]);

export function findingMatches(f: Finding, e: ExpectedIssue): boolean {
  if (f.file !== e.file) return false;
  if (!e.categories.includes(f.category)) return false;
  const text = `${f.title} ${f.explanation} ${f.suggestion ?? ""}`.toLowerCase();
  const keywordHit = e.keywords.some((k) => text.includes(k.toLowerCase()));
  const lineHit = e.line != null && f.line != null && Math.abs(f.line - e.line) <= LINE_TOLERANCE;
  return keywordHit || lineHit;
}

export interface CaseScore {
  id: string;
  clean: boolean;
  expected: number;
  found: number; // expected issues matched by at least one finding
  findings: number;
  matchedFindings: number; // findings that match some expected issue
  falsePositives: number; // clean PRs only: medium+ findings
  missed: string[];
}

export function scoreCase(c: EvalCase, review: Review): CaseScore {
  const matchedFindingIdx = new Set<number>();
  const missed: string[] = [];
  let found = 0;
  for (const e of c.expected) {
    let hit = false;
    review.findings.forEach((f, i) => {
      if (findingMatches(f, e)) {
        hit = true;
        matchedFindingIdx.add(i);
      }
    });
    if (hit) found++;
    else missed.push(e.description);
  }
  return {
    id: c.id,
    clean: c.clean,
    expected: c.expected.length,
    found,
    findings: review.findings.length,
    matchedFindings: matchedFindingIdx.size,
    falsePositives: c.clean ? review.findings.filter((f) => FP_SEVERITIES.has(f.severity)).length : 0,
    missed,
  };
}

export interface Summary {
  recall: number;
  precision: number;
  casesFullyCaught: number;
  buggyCases: number;
  cleanCases: number;
  cleanCasesWithFP: number;
}

export function summarize(scores: CaseScore[]): Summary {
  const buggy = scores.filter((s) => !s.clean);
  const clean = scores.filter((s) => s.clean);
  const expected = buggy.reduce((a, s) => a + s.expected, 0);
  const found = buggy.reduce((a, s) => a + s.found, 0);
  const findings = buggy.reduce((a, s) => a + s.findings, 0);
  const matched = buggy.reduce((a, s) => a + s.matchedFindings, 0);
  return {
    recall: expected ? found / expected : 0,
    // Strict: unmatched findings on buggy PRs count against precision even if they're valid.
    precision: findings ? matched / findings : 0,
    casesFullyCaught: buggy.filter((s) => s.found === s.expected).length,
    buggyCases: buggy.length,
    cleanCases: clean.length,
    cleanCasesWithFP: clean.filter((s) => s.falsePositives > 0).length,
  };
}
