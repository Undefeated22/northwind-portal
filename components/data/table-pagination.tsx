"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { toSearchParams, SIZE_OPTIONS } from "@/lib/table/query";
import type { TableQuery } from "@/lib/table/types";
import { cn } from "@/lib/cn";

export function TablePagination({
  basePath, query, total, shown,
}: {
  basePath: string;
  query: TableQuery;
  total: number;
  shown: number;
}) {
  const router = useRouter();
  const pages = Math.max(1, Math.ceil(total / query.size));
  const first = (query.page - 1) * query.size + 1;
  const last = first + shown - 1;

  const href = (page: number) => `${basePath}?${toSearchParams({ ...query, page })}`;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-1">
      <p className="text-[12.5px] text-ink-3 tabular-nums">
        Showing <span className="text-ink-2">{first.toLocaleString("en-US")}</span>–
        <span className="text-ink-2">{last.toLocaleString("en-US")}</span> of{" "}
        <span className="text-ink-2">{total.toLocaleString("en-US")}</span>
      </p>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
          Rows
          <select
            value={query.size}
            onChange={(e) => router.push(`${basePath}?${toSearchParams({ ...query, size: Number(e.target.value), page: 1 })}`)}
            className="h-7 pl-2 pr-6 rounded-control border border-line bg-surface text-[12.5px] text-ink-2 outline-none focus:border-accent"
          >
            {SIZE_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>

        <div className="flex items-center gap-1">
          <PageLink href={href(query.page - 1)} disabled={query.page <= 1} label="Previous page">
            <ChevronLeft className="size-4" aria-hidden />
          </PageLink>
          <span className="px-2 text-[12.5px] text-ink-3 tabular-nums">
            {query.page} / {pages}
          </span>
          <PageLink href={href(query.page + 1)} disabled={query.page >= pages} label="Next page">
            <ChevronRight className="size-4" aria-hidden />
          </PageLink>
        </div>
      </div>
    </div>
  );
}

function PageLink({
  href, disabled, label, children,
}: {
  href: string;
  disabled: boolean;
  label: string;
  children: React.ReactNode;
}) {
  const className = cn(
    "grid place-items-center size-7 rounded-control border border-line transition-colors",
    disabled ? "text-ink-4 opacity-45 pointer-events-none" : "text-ink-2 hover:bg-sunken hover:border-line-2",
  );
  // A disabled control must not be a focusable link.
  if (disabled) return <span className={className} aria-disabled="true" aria-label={label}>{children}</span>;
  return <Link href={href} className={className} aria-label={label}>{children}</Link>;
}
