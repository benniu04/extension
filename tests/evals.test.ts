import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { annotatePatch } from "@/lib/diff";
import type { PRFile } from "@/lib/github";
import type { Finding } from "@/lib/schema";
import { parseUnifiedDiff } from "../evals/parse-diff";
import { findingMatches, scoreCase, summarize, type EvalCase } from "../evals/score";

const finding = (over: Partial<Finding> = {}): Finding => ({
  category: "bug",
  severity: "high",
  file: "src/a.ts",
  line: 10,
  title: "Off-by-one in loop",
  explanation: "The loop skips the last element.",
  suggestion: null,
  confidence: 0.9,
  ...over,
});

const expected = {
  categories: ["bug" as const],
  file: "src/a.ts",
  line: 10,
  keywords: ["off-by-one"],
  description: "loop bound",
};

describe("findingMatches", () => {
  it("matches on file + category + keyword", () => {
    expect(findingMatches(finding({ line: 99 }), expected)).toBe(true);
  });
  it("matches on nearby line when keywords differ", () => {
    expect(findingMatches(finding({ title: "Wrong bound", explanation: "x", line: 12 }), expected)).toBe(true);
  });
  it("requires same file and an allowed category", () => {
    expect(findingMatches(finding({ file: "src/b.ts" }), expected)).toBe(false);
    expect(findingMatches(finding({ category: "style" }), expected)).toBe(false);
  });
});

describe("scoreCase / summarize", () => {
  const buggy: EvalCase = { id: "b", description: "", clean: false, source: { type: "synthetic", diff: "" }, expected: [expected] };
  const clean: EvalCase = { id: "c", description: "", clean: true, source: { type: "synthetic", diff: "" }, expected: [] };

  it("computes recall, strict precision and clean-PR false positives", () => {
    const s1 = scoreCase(buggy, { summary: "", riskLevel: "high", findings: [finding(), finding({ category: "style", file: "x" })] });
    const s2 = scoreCase(clean, { summary: "", riskLevel: "low", findings: [finding({ severity: "low" }), finding({ severity: "medium" })] });
    expect(s1).toMatchObject({ found: 1, expected: 1, findings: 2, matchedFindings: 1 });
    expect(s2.falsePositives).toBe(1);
    expect(summarize([s1, s2])).toMatchObject({ recall: 1, precision: 0.5, casesFullyCaught: 1, cleanCasesWithFP: 1 });
  });
});

describe("eval data integrity", () => {
  const root = join(__dirname, "..", "evals");
  const cases: EvalCase[] = JSON.parse(readFileSync(join(root, "cases.json"), "utf8"));

  it("has unique ids and every synthetic diff exists", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    const diffs = readdirSync(join(root, "synthetic"));
    for (const c of cases) if (c.source.type === "synthetic") expect(diffs).toContain(c.source.diff);
  });

  it("expected lines point at added lines of the named file (synthetic diffs and cached fixtures)", () => {
    for (const c of cases) {
      const files =
        c.source.type === "synthetic"
          ? parseUnifiedDiff(readFileSync(join(root, "synthetic", c.source.diff), "utf8"))
          : (JSON.parse(readFileSync(join(root, "fixtures", `${c.id}.json`), "utf8")) as { files: PRFile[] }).files;
      for (const e of c.expected) {
        const f = files.find((x) => x.filename === e.file);
        expect(f, `${c.id}: ${e.file}`).toBeDefined();
        if (e.line == null) continue;
        const annotated = annotatePatch(f!.patch!).split("\n");
        expect(annotated.some((l) => l.startsWith(`${String(e.line).padStart(5)} + `)), `${c.id} line ${e.line}`).toBe(true);
      }
    }
  });
});
