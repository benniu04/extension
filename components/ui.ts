import type { Category, Severity } from "@/lib/schema";

export const CATEGORY_LABEL: Record<Category, string> = {
  bug: "Bug",
  security: "Security",
  "missing-tests": "Missing tests",
  performance: "Performance",
  style: "Style",
};

export const CATEGORY_DOT: Record<Category, string> = {
  bug: "bg-rose-400",
  security: "bg-amber-400",
  "missing-tests": "bg-sky-400",
  performance: "bg-violet-400",
  style: "bg-zinc-400",
};

export const SEVERITY_STYLE: Record<Severity, string> = {
  critical: "bg-rose-500/15 text-rose-300 ring-rose-500/40",
  high: "bg-orange-500/15 text-orange-300 ring-orange-500/40",
  medium: "bg-amber-500/10 text-amber-200 ring-amber-500/30",
  low: "bg-zinc-500/10 text-zinc-300 ring-zinc-500/30",
};

export const SEVERITY_RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };

export const RISK_STYLE = {
  low: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40",
  medium: "bg-amber-500/15 text-amber-200 ring-amber-500/40",
  high: "bg-rose-500/15 text-rose-300 ring-rose-500/40",
} as const;
