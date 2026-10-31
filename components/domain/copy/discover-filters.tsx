"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Search, ShieldAlert } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/cn";

const SORTS = [
  ["quality", "Risk-adjusted"],
  ["return", "Return"],
  ["risk", "Lowest risk"],
  ["drawdown", "Smallest drawdown"],
  ["followers", "Most followed"],
  ["newest", "Newest"],
] as const;

const RISKS = [
  ["all", "All"],
  ["low", "Low"],
  ["moderate", "Moderate"],
  ["high", "High"],
  ["extreme", "Extreme"],
] as const;

/**
 * Sorting defaults to risk-adjusted, and choosing to sort by raw return says so
 * out loud. The reference's default sort was Return (Max), which put its most
 * dangerous strategy at the top of the page.
 */
export function DiscoverFilters({ sort, risk, search }: { sort: string; risk: string; search: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = React.useState(search);

  const push = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v || v === "all" || (k === "sort" && v === "quality")) next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next}`);
  };

  React.useEffect(() => {
    if (q === search) return;
    const t = setTimeout(() => push({ q: q || undefined }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-[300px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-ink-4 pointer-events-none" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search strategies"
            aria-label="Search strategies"
            className="w-full h-[var(--control-h)] pr-3 rounded-control border border-line bg-surface text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent transition-colors"
            style={{ paddingLeft: "2.1rem" }}
          />
        </div>

        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
          Sort
          <select
            value={sort}
            onChange={(e) => push({ sort: e.target.value })}
            className="h-[var(--control-h)] pl-2 pr-7 rounded-control border border-line bg-surface text-[13px] text-ink-2 outline-none focus:border-accent"
          >
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>

        <div className="flex items-center gap-1" role="group" aria-label="Filter by risk band">
          {RISKS.map(([v, l]) => (
            <button
              key={v}
              type="button"
              onClick={() => push({ risk: v })}
              aria-pressed={risk === v}
              className={cn(
                "h-[var(--control-h)] px-2.5 rounded-control border text-[12.5px] transition-colors",
                risk === v ? "border-accent-line bg-accent-soft text-accent" : "border-line bg-surface text-ink-2 hover:border-line-2",
              )}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {sort === "return" && (
        <div className="flex gap-2 rounded-control bg-warn-soft px-3 py-2">
          <ShieldAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
          <p className="text-[12.5px] text-ink-2 leading-snug">
            Sorted by raw return, which ignores how much was risked to earn it. The strategy at the top
            of this list is very often the one most likely to lose everything.
          </p>
        </div>
      )}
    </div>
  );
}
