import { describe, expect, it } from "vitest";
import { annotatePatch, fileTier, prepareDiff, skipReason } from "@/lib/diff";
import type { PRFile } from "@/lib/github";

const file = (filename: string, patch?: string, extra: Partial<PRFile> = {}): PRFile => ({
  filename,
  status: "modified",
  additions: 1,
  deletions: 1,
  patch,
  ...extra,
});

describe("annotatePatch", () => {
  it("numbers context and added lines with new-file line numbers", () => {
    const patch = ["@@ -10,3 +10,3 @@ fn()", " keep", "-old", "+new", " tail"].join("\n");
    expect(annotatePatch(patch).split("\n")).toEqual([
      "@@ -10,3 +10,3 @@ fn()",
      "   10   keep",
      "      - old",
      "   11 + new",
      "   12   tail",
    ]);
  });

  it("resets numbering at each hunk", () => {
    const patch = ["@@ -1 +1 @@", "+a", "@@ -50,2 +50,2 @@", " b", "+c"].join("\n");
    const lines = annotatePatch(patch).split("\n");
    expect(lines[1]).toBe("    1 + a");
    expect(lines[3]).toBe("   50   b");
    expect(lines[4]).toBe("   51 + c");
  });
});

describe("skipReason / fileTier", () => {
  it("skips lockfiles, generated, deleted and patchless files", () => {
    expect(skipReason(file("web/package-lock.json", "x"))).toBe("lockfile");
    expect(skipReason(file("dist/app.min.js", "x"))).toBe("generated");
    expect(skipReason(file("src/a.ts", "x", { status: "removed" }))).toBe("deleted");
    expect(skipReason(file("logo.png"))).toBe("binary");
    expect(skipReason(file("src/a.ts", "x"))).toBeNull();
  });

  it("orders source < tests < config < docs", () => {
    expect(fileTier("src/a.ts")).toBe(0);
    expect(fileTier("src/a.test.ts")).toBe(1);
    expect(fileTier("tests/test_a.py")).toBe(1);
    expect(fileTier("tsconfig.json")).toBe(2);
    expect(fileTier("README.md")).toBe(3);
  });
});

describe("prepareDiff", () => {
  const patch = (n: number) => "@@ -1 +1 @@\n" + Array.from({ length: n }, (_, i) => `+line ${i}`).join("\n");

  it("keeps original file order in the output", () => {
    const d = prepareDiff([file("README.md", patch(2)), file("src/a.ts", patch(2))]);
    expect(d.reviewed).toEqual(["README.md", "src/a.ts"]);
    expect(d.text.indexOf("README.md")).toBeLessThan(d.text.indexOf("src/a.ts"));
  });

  it("spends the budget on source before docs and records what was dropped", () => {
    const d = prepareDiff(
      [file("README.md", patch(400)), file("src/a.ts", patch(400)), file("yarn.lock", patch(5))],
      6_000,
    );
    expect(d.reviewed).toEqual(["src/a.ts"]);
    expect(d.truncated).toEqual(["src/a.ts"]);
    expect(d.text).toContain("[... diff truncated ...]");
    expect(d.text.length).toBeLessThanOrEqual(6_000);
    expect(d.skipped).toEqual(
      expect.arrayContaining([
        { file: "yarn.lock", reason: "lockfile" },
        { file: "README.md", reason: "budget" },
      ]),
    );
  });
});
