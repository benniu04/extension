"use client";

import { useObject } from "@ai-sdk/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PRInfo } from "@/app/api/pr/route";
import { CategoryFilter } from "@/components/CategoryFilter";
import { FindingCard } from "@/components/FindingCard";
import { ReviewSummary } from "@/components/ReviewSummary";
import { SEVERITY_RANK } from "@/components/ui";
import { CATEGORIES, ReviewSchema, type Category, type Finding } from "@/lib/schema";

// Merged PRs that a later fix or revert showed were buggy (from the eval set).
const EXAMPLES = [
  { label: "sindresorhus/ky#122", url: "https://github.com/sindresorhus/ky/pull/122" },
  { label: "go-chi/chi#919", url: "https://github.com/go-chi/chi/pull/919" },
  { label: "psf/requests#2845", url: "https://github.com/psf/requests/pull/2845" },
];

function isComplete(f: Partial<Finding> | undefined): f is Finding {
  return !!f && !!f.category && !!f.severity && !!f.file && !!f.title && !!f.explanation && typeof f.confidence === "number";
}

export default function Home() {
  const [input, setInput] = useState("");
  const [info, setInfo] = useState<PRInfo | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [filter, setFilter] = useState<Category | null>(null);

  const { object, submit, isLoading, error, stop, clear } = useObject({
    api: "/api/review",
    schema: ReviewSchema,
  });

  const run = useCallback(
    async (url: string) => {
      if (!url.trim()) return;
      stop();
      clear();
      setInfo(null);
      setFetchError(null);
      setFilter(null);
      setFetching(true);
      window.history.replaceState(null, "", `?pr=${encodeURIComponent(url.trim())}`);
      try {
        const res = await fetch("/api/pr", { method: "POST", body: JSON.stringify({ url }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Failed to load PR.");
        setInfo(data as PRInfo);
        submit({ url });
      } catch (e) {
        setFetchError(e instanceof Error ? e.message : String(e));
      } finally {
        setFetching(false);
      }
    },
    [stop, clear, submit],
  );

  // Shareable links: /?pr=owner/repo#123 runs the review on load. Reading the
  // query string in an effect (not during render) avoids a hydration mismatch.
  useEffect(() => {
    const pr = new URLSearchParams(window.location.search).get("pr");
    if (pr) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInput(pr);
      run(pr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findings = useMemo(() => (object?.findings ?? []).filter(isComplete), [object?.findings]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(CATEGORIES.map((k) => [k, 0])) as Record<Category, number>;
    findings.forEach((f) => c[f.category]++);
    return c;
  }, [findings]);

  // Group by file; files with the most severe finding first.
  const groups = useMemo(() => {
    const byFile = new Map<string, Finding[]>();
    for (const f of findings) {
      if (filter && f.category !== filter) continue;
      byFile.set(f.file, [...(byFile.get(f.file) ?? []), f]);
    }
    return [...byFile.entries()]
      .map(([file, items]) => ({
        file,
        items: items.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]),
      }))
      .sort((a, b) => SEVERITY_RANK[a.items[0].severity] - SEVERITY_RANK[b.items[0].severity]);
  }, [findings, filter]);

  const lineHref = (f: Finding) => {
    const anchor = info?.fileAnchors[f.file];
    return info && anchor ? `${info.meta.url}/files#diff-${anchor}${f.line != null ? `R${f.line}` : ""}` : undefined;
  };

  const busy = fetching || isLoading;
  const done = info && !isLoading && object?.findings !== undefined && !error;

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-50">PR Review Agent</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Paste a public GitHub pull request. Claude reads the diff and flags bugs, security issues, missing tests,
          performance problems and style issues worth fixing.
        </p>
      </header>

      <form
        className="mt-6 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="https://github.com/owner/repo/pull/123  or  owner/repo#123"
          aria-label="Pull request URL"
          className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
        />
        {isLoading ? (
          <button type="button" onClick={stop} className="rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200 hover:bg-zinc-800">
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="rounded-lg bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-40"
          >
            {fetching ? "Loading…" : "Review"}
          </button>
        )}
      </form>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        Try:
        {EXAMPLES.map((ex) => (
          <button
            key={ex.url}
            disabled={busy}
            onClick={() => {
              setInput(ex.url);
              run(ex.url);
            }}
            className="rounded-full border border-zinc-800 px-2.5 py-0.5 font-mono hover:border-zinc-600 hover:text-zinc-300 disabled:opacity-40"
          >
            {ex.label}
          </button>
        ))}
      </div>

      {info && (
        <div className="mt-8 space-y-6">
          <ReviewSummary info={info} summary={object?.summary} riskLevel={object?.riskLevel} streaming={isLoading} />

          {findings.length > 0 && <CategoryFilter counts={counts} active={filter} onChange={setFilter} />}

          {groups.map(({ file, items }) => (
            <section key={file}>
              <h2 className="mb-2 truncate font-mono text-sm text-zinc-400" title={file}>
                {file}
              </h2>
              <div className="space-y-3">
                {items.map((f, i) => (
                  <FindingCard key={`${f.title}-${i}`} finding={f} href={lineHref(f)} />
                ))}
              </div>
            </section>
          ))}

          {isLoading && (
            <p className="flex items-center gap-2 text-sm text-zinc-500">
              <span className="size-2 animate-pulse rounded-full bg-zinc-400" />
              Reviewing{findings.length ? ` · ${findings.length} finding${findings.length === 1 ? "" : "s"} so far` : "…"}
            </p>
          )}

          {done && findings.length === 0 && (
            <p className="rounded-lg border border-emerald-900 bg-emerald-950/30 p-4 text-sm text-emerald-200">
              No issues found in the reviewed files.
            </p>
          )}
        </div>
      )}

      {(fetchError || error) && (
        <div role="alert" className="mt-6 rounded-lg border border-rose-900 bg-rose-950/40 p-4 text-sm text-rose-200">
          {fetchError ?? error?.message}
        </div>
      )}
    </main>
  );
}
