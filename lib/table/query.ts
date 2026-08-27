import type { TableQuery } from "./types";

/**
 * Table state lives in the URL.
 *
 * The reference portal kept filter state in component memory, so a filtered view
 * could not be linked, bookmarked, or reproduced by support when a client
 * reported something odd. Scrolling past the filter row also made the active
 * filters invisible.
 */

export const DEFAULT_SIZE = 25;
export const SIZE_OPTIONS = [10, 25, 50, 100] as const;

/** Reserved keys; anything else in the query string is a column filter. */
const RESERVED = new Set(["q", "sort", "dir", "page", "size", "from", "to", "cols"]);

export function parseQuery(params: Record<string, string | string[] | undefined>): TableQuery {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const filters: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(params)) {
    if (RESERVED.has(key) || value === undefined) continue;
    const values = (Array.isArray(value) ? value : [value]).flatMap((v) => v.split(",")).filter(Boolean);
    if (values.length) filters[key] = values;
  }

  const size = Number(one("size"));
  const page = Number(one("page"));

  return {
    search: one("q")?.trim() || undefined,
    sort: one("sort"),
    dir: one("dir") === "asc" ? "asc" : "desc",
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
    size: (SIZE_OPTIONS as readonly number[]).includes(size) ? size : DEFAULT_SIZE,
    from: one("from") || undefined,
    to: one("to") || undefined,
    filters,
    columns: one("cols")?.split(",").filter(Boolean),
  };
}

/** Serialise back to a query string, omitting anything at its default. */
export function toSearchParams(query: Partial<TableQuery>): URLSearchParams {
  const p = new URLSearchParams();
  if (query.search) p.set("q", query.search);
  if (query.sort) p.set("sort", query.sort);
  if (query.dir && query.dir !== "desc") p.set("dir", query.dir);
  if (query.page && query.page > 1) p.set("page", String(query.page));
  if (query.size && query.size !== DEFAULT_SIZE) p.set("size", String(query.size));
  if (query.from) p.set("from", query.from);
  if (query.to) p.set("to", query.to);
  if (query.columns?.length) p.set("cols", query.columns.join(","));
  for (const [key, values] of Object.entries(query.filters ?? {})) {
    if (values.length) p.set(key, values.join(","));
  }
  return p;
}

/** True when anything is narrowing the result set — drives the empty state. */
export const isNarrowed = (q: TableQuery): boolean =>
  Boolean(q.search || q.from || q.to || Object.values(q.filters).some((v) => v.length));

export function visibleColumns<C extends { key: string; sticky?: boolean; defaultVisible?: boolean }>(
  columns: C[],
  q: TableQuery,
): C[] {
  if (!q.columns?.length) return columns.filter((c) => c.defaultVisible !== false);
  const chosen = new Set(q.columns);
  // A sticky column is never hidden — it is what identifies the row.
  return columns.filter((c) => c.sticky || chosen.has(c.key));
}
