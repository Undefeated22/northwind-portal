import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronsUpDown, type LucideIcon } from "lucide-react";
import { alignFor, isNumeric, renderCell } from "@/lib/table/render";
import { toSearchParams, isNarrowed, visibleColumns } from "@/lib/table/query";
import type { ColumnDef, TableQuery, TableResult } from "@/lib/table/types";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { TableSkeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { TablePagination } from "./table-pagination";

/**
 * ONE table for every report.
 *
 * Sorting, filtering and paging all happen on the server and all live in the
 * URL, so a view is linkable and the filters stay visible instead of scrolling
 * away above the rows. Below 768px the same column config renders as stacked
 * record cards rather than a sideways-scrolling table nobody can read.
 */
export function DataTable<Row>({
  columns,
  result,
  query,
  basePath,
  rowKey,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  emptyAction,
  rowHref,
}: {
  columns: ColumnDef<Row>[];
  result: TableResult<Row>;
  query: TableQuery;
  basePath: string;
  rowKey: (row: Row) => string;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyDescription: string;
  emptyAction?: React.ReactNode;
  rowHref?: (row: Row) => string;
}) {
  const visible = visibleColumns(columns, query);
  const narrowed = isNarrowed(query);
  const { rows, total, unfilteredTotal } = result;

  const sortHref = (key: string) => {
    const next = { ...query, sort: key, dir: query.sort === key && query.dir === "desc" ? "asc" : "desc", page: 1 } as TableQuery;
    return `${basePath}?${toSearchParams(next)}`;
  };

  if (!rows.length) {
    return (
      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        {/* "No matches" and "no records at all" are different problems with
            different fixes. The reference collapsed both into "No Data". */}
        {narrowed && unfilteredTotal > 0 ? (
          <EmptyState
            variant="filtered"
            icon={emptyIcon}
            title="No rows match these filters"
            description={`There ${unfilteredTotal === 1 ? "is" : "are"} ${unfilteredTotal.toLocaleString("en-US")} ${unfilteredTotal === 1 ? "record" : "records"} in total. Try widening the date range or clearing a filter.`}
            action={<LinkButton href={basePath} variant="secondary" size="md">Clear all filters</LinkButton>}
          />
        ) : (
          <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyDescription} action={emptyAction} />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* ── desktop: a real table ─────────────────────────────────────── */}
      <div className="hidden md:block bg-surface border border-line rounded-[10px] shadow-e1 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                {visible.map((col) => {
                  const active = query.sort === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      style={{ width: col.width }}
                      aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : undefined}
                      className={cn(
                        "sticky top-0 z-10 bg-sunken border-b border-line label !text-[10px] whitespace-nowrap",
                        "px-3 py-2.5",
                        alignFor(col.type),
                        col.sticky && "left-0 z-20",
                      )}
                    >
                      {col.sortable ? (
                        <Link
                          href={sortHref(col.key)}
                          title={col.hint}
                          className={cn(
                            "inline-flex items-center gap-1 hover:text-ink transition-colors",
                            isNumeric(col.type) && "flex-row-reverse",
                            active && "!text-accent",
                          )}
                        >
                          {col.header}
                          {active ? (
                            query.dir === "asc"
                              ? <ArrowUp className="size-3" aria-hidden />
                              : <ArrowDown className="size-3" aria-hidden />
                          ) : (
                            <ChevronsUpDown className="size-3 opacity-40" aria-hidden />
                          )}
                        </Link>
                      ) : (
                        <span title={col.hint}>{col.header}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const href = rowHref?.(row);
                return (
                  <tr
                    key={rowKey(row)}
                    className="border-b border-line last:border-b-0 hover:bg-sunken/60 transition-colors"
                  >
                    {visible.map((col) => (
                      <td
                        key={col.key}
                        style={{ height: "var(--row-h)" }}
                        className={cn(
                          "px-3 align-middle whitespace-nowrap",
                          alignFor(col.type),
                          col.sticky && "sticky left-0 bg-surface",
                        )}
                      >
                        {col.sticky && href ? (
                          <Link href={href} className="text-accent hover:underline underline-offset-4">
                            {renderCell(col.type, col.get(row))}
                          </Link>
                        ) : (
                          renderCell(col.type, col.get(row))
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── mobile: the same config as record cards ───────────────────── */}
      <ul className="md:hidden flex flex-col gap-2">
        {rows.map((row) => {
          const title = visible.find((c) => c.mobileRole === "title") ?? visible[0];
          const subtitle = visible.find((c) => c.mobileRole === "subtitle");
          const headline = visible.find((c) => c.mobileRole === "value");
          const meta = visible.filter((c) => c.mobileRole === "meta" || c.mobileRole === undefined)
            .filter((c) => c !== title && c !== subtitle && c !== headline);

          return (
            <li key={rowKey(row)} className="bg-surface border border-line rounded-[10px] shadow-e1 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium text-ink truncate">
                    {renderCell(title.type, title.get(row))}
                  </div>
                  {subtitle && (
                    <div className="text-[12px] text-ink-3 mt-0.5">
                      {renderCell(subtitle.type, subtitle.get(row))}
                    </div>
                  )}
                </div>
                {headline && <div className="shrink-0 text-right">{renderCell(headline.type, headline.get(row))}</div>}
              </div>
              {meta.length > 0 && (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-2.5 border-t border-line text-[12px]">
                  {meta.map((col) => (
                    <div key={col.key} className="flex justify-between gap-2 min-w-0">
                      <dt className="text-ink-3 truncate">{col.header}</dt>
                      <dd className="text-right shrink-0">{renderCell(col.type, col.get(row))}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ul>

      <TablePagination basePath={basePath} query={query} total={total} shown={rows.length} />
    </div>
  );
}

/** Skeleton at the real column count and row height, not a spinner. */
export function DataTableSkeleton({ columns }: { columns: number }) {
  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 overflow-hidden">
      <div className="h-10 bg-sunken border-b border-line" />
      <TableSkeleton rows={8} cols={columns} />
    </div>
  );
}
