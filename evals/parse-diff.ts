import type { PRFile } from "../lib/github";

/**
 * Split a `git diff`-style multi-file unified diff into GitHub-API-shaped files,
 * so synthetic eval cases go through exactly the same pipeline as real PRs.
 */
export function parseUnifiedDiff(diff: string): PRFile[] {
  const files: PRFile[] = [];
  const chunks = diff.split(/^diff --git /m).slice(1);
  for (const chunk of chunks) {
    const lines = chunk.split("\n");
    const header = lines[0].match(/^a\/(\S+) b\/(\S+)/);
    if (!header) continue;
    const firstHunk = lines.findIndex((l) => l.startsWith("@@"));
    const meta = lines.slice(0, firstHunk === -1 ? lines.length : firstHunk);
    const body = firstHunk === -1 ? [] : lines.slice(firstHunk);
    while (body.length && body[body.length - 1] === "") body.pop();

    const status = meta.some((l) => l.startsWith("new file"))
      ? "added"
      : meta.some((l) => l.startsWith("deleted file"))
        ? "removed"
        : "modified";
    files.push({
      filename: header[2],
      status,
      additions: body.filter((l) => l.startsWith("+")).length,
      deletions: body.filter((l) => l.startsWith("-")).length,
      patch: body.length ? body.join("\n") : undefined,
    });
  }
  return files;
}
