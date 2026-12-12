export interface PRRef {
  owner: string;
  repo: string;
  number: number;
}

const NAME = "[A-Za-z0-9_.-]+";
const URL_RE = new RegExp(
  `^(?:https?://)?(?:www\\.)?github\\.com/(${NAME})/(${NAME})/pull/(\\d+)(?:[/?#].*)?$`,
);
const SHORT_RE = new RegExp(`^(${NAME})/(${NAME})(?:#|/pull/|\\s+)(\\d+)$`);

/**
 * Accepts a full PR URL (with or without scheme, with trailing /files etc.)
 * or a short form like "owner/repo#123", "owner/repo 123", "owner/repo/pull/123".
 * Returns null when the input isn't a recognizable PR reference.
 */
export function parsePRUrl(input: string): PRRef | null {
  const s = input.trim();
  const m = s.match(URL_RE) ?? s.match(SHORT_RE);
  if (!m) return null;
  const [, owner, repo, num] = m;
  const number = Number(num);
  if (!Number.isSafeInteger(number) || number <= 0) return null;
  return { owner, repo: repo.replace(/\.git$/, ""), number };
}

export function prUrl({ owner, repo, number }: PRRef): string {
  return `https://github.com/${owner}/${repo}/pull/${number}`;
}
