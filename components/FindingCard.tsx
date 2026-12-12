import type { Finding } from "@/lib/schema";
import { CATEGORY_DOT, CATEGORY_LABEL, SEVERITY_STYLE } from "./ui";

export function FindingCard({ finding, href }: { finding: Finding; href?: string }) {
  const lowConfidence = finding.confidence < 0.5;
  return (
    <article
      className={`rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 ${lowConfidence ? "opacity-70" : ""}`}
    >
      <header className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`rounded px-1.5 py-0.5 font-medium uppercase tracking-wide ring-1 ${SEVERITY_STYLE[finding.severity]}`}>
          {finding.severity}
        </span>
        <span className="flex items-center gap-1.5 text-zinc-400">
          <span className={`size-2 rounded-full ${CATEGORY_DOT[finding.category]}`} />
          {CATEGORY_LABEL[finding.category]}
        </span>
        {finding.line != null && (
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            className="font-mono text-zinc-500 hover:text-zinc-200 hover:underline"
          >
            line {finding.line}
          </a>
        )}
        <span className="ml-auto text-zinc-500" title="Model's self-reported confidence">
          {lowConfidence && "low confidence · "}
          {Math.round(finding.confidence * 100)}%
        </span>
      </header>
      <h3 className="mt-2 font-medium text-zinc-100">{finding.title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-zinc-300">{finding.explanation}</p>
      {finding.suggestion && (
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-300">
          {finding.suggestion}
        </pre>
      )}
    </article>
  );
}
