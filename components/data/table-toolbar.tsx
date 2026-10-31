"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, Columns3, Download, X, Rows2, Rows3, Check } from "lucide-react";
import { toSearchParams, isNarrowed, visibleColumns } from "@/lib/table/query";
import type { ColumnMeta, TableQuery } from "@/lib/table/types";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Menu, MenuTrigger, MenuContent, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { useDensity } from "@/components/shell/density";
import { cn } from "@/lib/cn";

/**
 * One toolbar above the rows, not a second filter row inside the table header.
 *
 * The reference put filters in the header row, so scrolling hid what was
 * filtering the data, and two of its four reports used a different pattern
 * again. Active filters here are chips: visible, and individually removable.
 */
export function TableToolbar({
  columns, query, basePath, exportPath, searchPlaceholder, total,
}: {
  columns: ColumnMeta[];
  query: TableQuery;
  basePath: string;
  exportPath: string;
  searchPlaceholder: string;
  total: number;
}) {
  const router = useRouter();
  const { density, setDensity } = useDensity();
  const [search, setSearch] = React.useState(query.search ?? "");
  const visible = visibleColumns(columns, query);
  const narrowed = isNarrowed(query);

  const push = (next: Partial<TableQuery>) =>
    router.push(`${basePath}?${toSearchParams({ ...query, page: 1, ...next })}`);

  // Debounced so typing does not fire a navigation per keystroke.
  React.useEffect(() => {
    if ((query.search ?? "") === search) return;
    const t = setTimeout(() => push({ search: search || undefined }), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const toggleColumn = (key: string) => {
    const current = new Set(visible.map((c) => c.key));
    if (current.has(key)) current.delete(key);
    else current.add(key);
    push({ columns: columns.filter((c) => current.has(c.key)).map((c) => c.key) });
  };

  const enumColumns = columns.filter((c) => c.type.kind === "enum" && c.filterable);
  const exportHref = `${exportPath}?${toSearchParams(query)}`;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-ink-4 pointer-events-none" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="w-full h-[var(--control-h)] pl-8.5 pr-3 rounded-control border border-line bg-surface
                       text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent transition-colors"
            style={{ paddingLeft: "2.1rem" }}
          />
        </div>

        {/* Date range is a first-class control, not a footnote. */}
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={query.from ?? ""}
            onChange={(e) => push({ from: e.target.value || undefined })}
            aria-label="From date"
            className="h-[var(--control-h)] px-2.5 rounded-control border border-line bg-surface text-[12.5px] text-ink-2 outline-none focus:border-accent"
          />
          <span className="text-ink-4 text-[12px]">to</span>
          <input
            type="date"
            value={query.to ?? ""}
            onChange={(e) => push({ to: e.target.value || undefined })}
            aria-label="To date"
            className="h-[var(--control-h)] px-2.5 rounded-control border border-line bg-surface text-[12.5px] text-ink-2 outline-none focus:border-accent"
          />
        </div>

        {enumColumns.map((col) => {
          const options = col.type.kind === "enum" ? col.type.options : [];
          const selected = new Set(query.filters[col.key] ?? []);
          return (
            <Menu key={col.key}>
              <MenuTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "inline-flex items-center gap-1.5 h-[var(--control-h)] px-2.5 rounded-control border text-[13px] transition-colors",
                    selected.size
                      ? "border-accent-line bg-accent-soft text-accent"
                      : "border-line bg-surface text-ink-2 hover:border-line-2",
                  )}
                >
                  <SlidersHorizontal className="size-3.5" aria-hidden />
                  {col.header}
                  {selected.size > 0 && <span className="tabular-nums">· {selected.size}</span>}
                </button>
              </MenuTrigger>
              <MenuContent align="start">
                <MenuLabel>{col.header}</MenuLabel>
                {options.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => {
                      const next = new Set(selected);
                      if (next.has(o.value)) next.delete(o.value);
                      else next.add(o.value);
                      push({ filters: { ...query.filters, [col.key]: [...next] } });
                    }}
                    className="w-full flex items-center gap-2.5 h-8 px-2 rounded-control text-[13.5px] text-ink-2 hover:bg-sunken text-left"
                  >
                    <span className={cn(
                      "grid place-items-center size-4 rounded-[4px] border",
                      selected.has(o.value) ? "bg-accent border-accent text-accent-fg" : "border-line-2",
                    )}>
                      {selected.has(o.value) && <Check className="size-3" strokeWidth={3} aria-hidden />}
                    </span>
                    {o.label}
                  </button>
                ))}
              </MenuContent>
            </Menu>
          );
        })}

        <div className="ml-auto flex items-center gap-1.5">
          <Button
            variant="secondary"
            size="md"
            onClick={() => setDensity(density === "compact" ? "comfortable" : "compact")}
            aria-label={`Use ${density === "compact" ? "comfortable" : "compact"} rows`}
            title={`Use ${density === "compact" ? "comfortable" : "compact"} rows`}
          >
            {density === "compact" ? <Rows2 aria-hidden /> : <Rows3 aria-hidden />}
          </Button>

          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" size="md">
                <Columns3 aria-hidden /> <span className="hidden sm:inline">Columns</span>
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuLabel>Visible columns</MenuLabel>
              {columns.map((col) => {
                const on = visible.some((c) => c.key === col.key);
                return (
                  <button
                    key={col.key}
                    type="button"
                    disabled={col.sticky}
                    onClick={() => toggleColumn(col.key)}
                    className={cn(
                      "w-full flex items-center gap-2.5 h-8 px-2 rounded-control text-[13.5px] text-left",
                      col.sticky ? "text-ink-4 cursor-not-allowed" : "text-ink-2 hover:bg-sunken",
                    )}
                    title={col.sticky ? "This column identifies the row and cannot be hidden" : undefined}
                  >
                    <span className={cn(
                      "grid place-items-center size-4 rounded-[4px] border shrink-0",
                      on ? "bg-accent border-accent text-accent-fg" : "border-line-2",
                    )}>
                      {on && <Check className="size-3" strokeWidth={3} aria-hidden />}
                    </span>
                    {col.header}
                  </button>
                );
              })}
            </MenuContent>
          </Menu>

          {/* Exports the CURRENT query, not everything — what you see is what you
              get. A real link, so it works with JS disabled and can be opened in
              a new tab. */}
          <LinkButton href={exportHref} variant="secondary" size="md" prefetch={false}>
            <Download aria-hidden /> <span className="hidden sm:inline">Export</span>
          </LinkButton>
        </div>
      </div>

      {narrowed && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] text-ink-3">
            {total.toLocaleString("en-US")} matching
          </span>
          {query.search && (
            <Chip label={`“${query.search}”`} onClear={() => { setSearch(""); push({ search: undefined }); }} />
          )}
          {query.from && <Chip label={`from ${query.from}`} onClear={() => push({ from: undefined })} />}
          {query.to && <Chip label={`to ${query.to}`} onClear={() => push({ to: undefined })} />}
          {Object.entries(query.filters).flatMap(([key, values]) => {
            const col = columns.find((c) => c.key === key);
            if (!col || col.type.kind !== "enum") return [];
            return values.map((v) => {
              const option = col.type.kind === "enum" ? col.type.options.find((o) => o.value === v) : undefined;
              return (
                <Chip
                  key={`${key}-${v}`}
                  label={`${col.header}: ${option?.label ?? v}`}
                  onClear={() => push({ filters: { ...query.filters, [key]: values.filter((x) => x !== v) } })}
                />
              );
            });
          })}
          <button
            type="button"
            onClick={() => { setSearch(""); router.push(basePath); }}
            className="text-[12px] text-accent hover:underline underline-offset-4 ml-1"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-[5px] bg-accent-soft border border-accent-line px-1.5 py-0.5 text-[11.5px] text-accent">
      {label}
      <button type="button" onClick={onClear} aria-label={`Remove filter ${label}`} className="hover:text-ink">
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}
