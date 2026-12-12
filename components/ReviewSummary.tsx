import type { PRInfo } from "@/app/api/pr/route";
import type { Review } from "@/lib/schema";
import { RISK_STYLE } from "./ui";

const REASON_LABEL = {
  lockfile: "lockfile",
  generated: "generated",
  binary: "binary / no diff",
  deleted: "deleted",
  budget: "too large to fit",
} as const;

export function ReviewSummary({
  info,
  summary,
  riskLevel,
  streaming,
}: {
  info: PRInfo;
  summary?: string;
  riskLevel?: Review["riskLevel"];
  streaming: boolean;
}) {
  const { meta, ref } = info;
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <a href={meta.url} target="_blank" rel="noreferrer" className="text-lg font-semibold text-zinc-50 hover:underline">
            {meta.title}
          </a>
          <p className="mt-1 font-mono text-xs text-zinc-500">
            {ref.owner}/{ref.repo}#{ref.number} · {meta.author} · {meta.headRef} → {meta.baseRef}
          </p>
        </div>
        {riskLevel && (
          <span className={`rounded-md px-2 py-1 text-xs font-medium uppercase tracking-wide ring-1 ${RISK_STYLE[riskLevel]}`}>
            {riskLevel} risk
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-4 font-mono text-xs">
        <span className="text-emerald-400">+{meta.additions}</span>
        <span className="text-rose-400">−{meta.deletions}</span>
        <span className="text-zinc-400">{meta.changedFiles} files</span>
        <span className="text-zinc-500">
          {info.reviewed.length} reviewed
          {info.truncated.length > 0 && `, ${info.truncated.length} truncated`}
        </span>
      </div>

      <div className="mt-4 text-sm leading-relaxed text-zinc-200">
        {summary ? (
          <p>{summary}</p>
        ) : streaming ? (
          <div className="space-y-2" aria-label="Loading summary">
            <div className="h-3 w-full animate-pulse rounded bg-zinc-800" />
            <div className="h-3 w-4/5 animate-pulse rounded bg-zinc-800" />
          </div>
        ) : null}
      </div>

      {info.skipped.length > 0 && (
        <details className="mt-4 text-xs text-zinc-500">
          <summary className="cursor-pointer hover:text-zinc-300">
            {info.skipped.length} file{info.skipped.length === 1 ? "" : "s"} not reviewed
          </summary>
          <ul className="mt-2 space-y-1 font-mono">
            {info.skipped.map((s) => (
              <li key={s.file}>
                {s.file} <span className="text-zinc-600">({REASON_LABEL[s.reason]})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
