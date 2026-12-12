import { createHash } from "node:crypto";
import { INVALID_URL_MESSAGE, readUrl, toErrorResponse } from "@/lib/api-errors";
import { parsePRUrl } from "@/lib/parse-pr-url";
import { loadContext } from "@/lib/review";

export type PRInfo = NonNullable<Awaited<ReturnType<typeof getInfo>>>;

async function getInfo(url: string) {
  const ref = parsePRUrl(url);
  if (!ref) return null;
  const { pr, diff } = await loadContext(ref);
  return {
    ref,
    meta: pr.meta,
    reviewed: diff.reviewed,
    // GitHub's "Files changed" anchors are #diff-<sha256(path)>; precompute so the UI can deep-link findings.
    fileAnchors: Object.fromEntries(
      pr.files.map((f) => [f.filename, createHash("sha256").update(f.filename).digest("hex")]),
    ) as Record<string, string>,
    truncated: diff.truncated,
    skipped: diff.skipped,
  };
}

/** PR metadata + which files will be reviewed. Called before /api/review so the UI can show the header immediately. */
export async function POST(req: Request) {
  const url = await readUrl(req);
  try {
    const info = url ? await getInfo(url) : null;
    if (!info) return Response.json({ error: INVALID_URL_MESSAGE }, { status: 400 });
    return Response.json(info);
  } catch (err) {
    const { message, status } = toErrorResponse(err);
    return Response.json({ error: message }, { status });
  }
}
