import { CATEGORIES, type Category } from "@/lib/schema";
import { CATEGORY_DOT, CATEGORY_LABEL } from "./ui";

export function CategoryFilter({
  counts,
  active,
  onChange,
}: {
  counts: Record<Category, number>;
  active: Category | null;
  onChange: (c: Category | null) => void;
}) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const chip = (selected: boolean) =>
    `flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
      selected
        ? "border-zinc-400 bg-zinc-100 text-zinc-900"
        : "border-zinc-800 text-zinc-300 hover:border-zinc-600"
    }`;

  return (
    <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Filter by category">
      <button className={chip(active === null)} onClick={() => onChange(null)} aria-pressed={active === null}>
        All <span className="tabular-nums opacity-60">{total}</span>
      </button>
      {CATEGORIES.filter((c) => counts[c] > 0).map((c) => (
        <button key={c} className={chip(active === c)} onClick={() => onChange(active === c ? null : c)} aria-pressed={active === c}>
          <span className={`size-2 rounded-full ${CATEGORY_DOT[c]}`} />
          {CATEGORY_LABEL[c]} <span className="tabular-nums opacity-60">{counts[c]}</span>
        </button>
      ))}
    </div>
  );
}
