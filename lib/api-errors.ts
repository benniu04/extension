import { GitHubError } from "./github";
import { EmptyDiffError } from "./review";

/** Map known errors to a user-facing message + HTTP status; hide everything else. */
export function toErrorResponse(err: unknown): { message: string; status: number } {
  if (err instanceof GitHubError || err instanceof EmptyDiffError) {
    return { message: err.message, status: err.status };
  }
  console.error("[api] unexpected error", err);
  return { message: "Something went wrong while reviewing this PR.", status: 500 };
}

export async function readUrl(req: Request): Promise<string | null> {
  try {
    const body = (await req.json()) as { url?: unknown };
    return typeof body.url === "string" ? body.url : null;
  } catch {
    return null;
  }
}

export const INVALID_URL_MESSAGE =
  "That doesn't look like a GitHub pull request. Use https://github.com/owner/repo/pull/123 or owner/repo#123.";
