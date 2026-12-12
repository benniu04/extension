import { describe, expect, it } from "vitest";
import { parsePRUrl } from "@/lib/parse-pr-url";

describe("parsePRUrl", () => {
  const expected = { owner: "vercel", repo: "next.js", number: 123 };

  it.each([
    "https://github.com/vercel/next.js/pull/123",
    "http://github.com/vercel/next.js/pull/123",
    "github.com/vercel/next.js/pull/123",
    "https://www.github.com/vercel/next.js/pull/123/files",
    "https://github.com/vercel/next.js/pull/123#issuecomment-1",
    "https://github.com/vercel/next.js/pull/123?diff=split",
    "  https://github.com/vercel/next.js/pull/123  ",
    "vercel/next.js#123",
    "vercel/next.js 123",
    "vercel/next.js/pull/123",
  ])("parses %s", (input) => {
    expect(parsePRUrl(input)).toEqual(expected);
  });

  it.each([
    "",
    "https://github.com/vercel/next.js",
    "https://github.com/vercel/next.js/issues/123",
    "https://gitlab.com/vercel/next.js/pull/123",
    "https://github.com/vercel/next.js/pull/0",
    "https://github.com/vercel/next.js/pull/abc",
    "vercel#123",
    "https://evil.com/github.com/a/b/pull/1",
  ])("rejects %j", (input) => {
    expect(parsePRUrl(input)).toBeNull();
  });
});
