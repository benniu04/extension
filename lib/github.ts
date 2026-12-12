import type { PRRef } from "./parse-pr-url";

export interface PRMeta {
  title: string;
  body: string;
  author: string;
  url: string;
  state: string;
  merged: boolean;
  baseRef: string;
  headRef: string;
  headSha: string;
  additions: number;
  deletions: number;
  changedFiles: number;
}

export interface PRFile {
  filename: string;
  status: string; // added | modified | removed | renamed | ...
  additions: number;
  deletions: number;
  patch?: string; // absent for binaries and very large diffs
}

export interface PRData {
  ref: PRRef;
  meta: PRMeta;
  files: PRFile[];
}

/** Error with a message that is safe to show to the user and an HTTP status for the API. */
export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

const API = "https://api.github.com";
const MAX_FILE_PAGES = 3; // 300 files is plenty for a review MVP
const CACHE_TTL_MS = 10 * 60 * 1000;

// Per-instance cache: /api/pr and /api/review fetch the same PR back to back,
// and the unauthenticated GitHub limit is only 60 requests/hour.
const cache = new Map<string, { at: number; data: PRData }>();

async function gh<T>(path: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "pr-review-agent",
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const res = await fetch(`${API}${path}`, { headers, cache: "no-store" });
  if (res.ok) return (await res.json()) as T;

  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    const mins = reset ? Math.max(1, Math.ceil((reset - Date.now()) / 60000)) : null;
    throw new GitHubError(
      `GitHub API rate limit reached${mins ? `; try again in ~${mins} min` : ""}. Set GITHUB_TOKEN to raise the limit.`,
      429,
    );
  }
  if (res.status === 404) {
    throw new GitHubError("Pull request not found. Check the URL; private repositories aren't supported.", 404);
  }
  throw new GitHubError(`GitHub API error (${res.status}).`, 502);
}

interface RawPR {
  title: string;
  body: string | null;
  user: { login: string } | null;
  html_url: string;
  state: string;
  merged: boolean;
  base: { ref: string };
  head: { ref: string; sha: string };
  additions: number;
  deletions: number;
  changed_files: number;
}

export async function fetchPR(ref: PRRef): Promise<PRData> {
  const key = `${ref.owner}/${ref.repo}#${ref.number}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  const base = `/repos/${ref.owner}/${ref.repo}/pulls/${ref.number}`;
  const pr = await gh<RawPR>(base);

  const pages = Math.min(MAX_FILE_PAGES, Math.max(1, Math.ceil(pr.changed_files / 100)));
  const fileLists = await Promise.all(
    Array.from({ length: pages }, (_, i) => gh<PRFile[]>(`${base}/files?per_page=100&page=${i + 1}`)),
  );

  const data: PRData = {
    ref,
    meta: {
      title: pr.title,
      body: pr.body ?? "",
      author: pr.user?.login ?? "unknown",
      url: pr.html_url,
      state: pr.state,
      merged: pr.merged,
      baseRef: pr.base.ref,
      headRef: pr.head.ref,
      headSha: pr.head.sha,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changed_files,
    },
    files: fileLists.flat().map(({ filename, status, additions, deletions, patch }) => ({
      filename,
      status,
      additions,
      deletions,
      patch,
    })),
  };
  cache.set(key, { at: Date.now(), data });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  return data;
}
