/**
 * Keyset paging, with a tiebreak.
 *
 * A cursor of `createdAt` alone plus a strict `<` silently drops rows whenever
 * two records share a timestamp, which a millisecond clock, a bulk insert, or a
 * caller-supplied clock all produce. The dropped row is never delivered on any
 * page. The cursor is therefore composite and opaque, so callers cannot
 * hand-build a lossy one.
 */
export type Page<T> = {
  items: readonly T[];
  /** Total matching rows, when the source can count them cheaply. */
  total?: number;
  /** True when more rows exist beyond this page. */
  hasMore: boolean;
  /** Opaque. Pass back verbatim; never parse or construct one. */
  nextCursor?: string;
};

export type Cursor = { at: string; id: string };

export const encodeCursor = (c: Cursor): string =>
  Buffer.from(`${c.at} ${c.id}`, "utf8").toString("base64url");

export function decodeCursor(raw: string): Cursor | undefined {
  try {
    const parts = Buffer.from(raw, "base64url").toString("utf8").split(" ");
    const [at, id] = parts;
    return at && id ? { at, id } : undefined;
  } catch {
    return undefined;
  }
}

/** Descending keyset comparison: strictly before (at, id). */
export const beforeCursor = (row: { at: string; id: string }, c: Cursor): boolean =>
  row.at < c.at || (row.at === c.at && row.id < c.id);

/**
 * Slice a descending-sorted list into a page.
 * `rows` must already be sorted by (at desc, id desc).
 */
export function paginate<T extends { at: string; id: string }>(
  rows: readonly T[],
  limit: number,
  cursor?: string,
): Page<T> {
  const c = cursor ? decodeCursor(cursor) : undefined;
  const filtered = c ? rows.filter((r) => beforeCursor(r, c)) : rows;
  const items = filtered.slice(0, limit);
  const hasMore = filtered.length > items.length;
  const last = items[items.length - 1];
  return {
    items,
    total: rows.length,
    hasMore,
    nextCursor: hasMore && last ? encodeCursor({ at: last.at, id: last.id }) : undefined,
  };
}
