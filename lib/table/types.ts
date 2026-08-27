import type { Money } from "@/lib/format";

/**
 * A column declares its TYPE, and everything else is derived from it:
 * alignment, formatting, the sort comparator, which filter control to render,
 * and how the value serialises into CSV.
 *
 * The reference portal hand-wrote every cell in every one of its four reports,
 * which is why no two of them behaved the same way.
 */
export type ColumnType =
  | { kind: "text" }
  /** Reference numbers, hashes, account numbers. Mono, never wrapped. */
  | { kind: "id" }
  /** Minor-unit integer plus currency. Right-aligned, tabular. */
  | { kind: "money" }
  /** Same, but signed and carrying a direction glyph — P&L, deltas. */
  | { kind: "signedMoney" }
  | { kind: "number"; decimals?: number }
  /** Stored in basis points so it is an integer, rendered as a percentage. */
  | { kind: "percentBps"; decimals?: number }
  | { kind: "timestamp" }
  | { kind: "date" }
  | { kind: "enum"; options: readonly EnumOption[] };

export type EnumOption = {
  value: string;
  label: string;
  tone?: "neutral" | "accent" | "positive" | "negative" | "warning" | "demo";
};

/** Where a column goes when the table becomes a stack of cards under 768px. */
export type MobileRole = "title" | "subtitle" | "value" | "meta" | "hidden";

export type ColumnDef<Row> = {
  key: string;
  header: string;
  type: ColumnType;
  /** Pulls the raw value. Formatting is the table's job, never the caller's. */
  get: (row: Row) => unknown;
  sortable?: boolean;
  /** Renders a control in the filter bar. Enum and date get theirs for free. */
  filterable?: boolean;
  /** Columns off by default still appear in the column picker. */
  defaultVisible?: boolean;
  /** Pinned left and kept visible while the body scrolls sideways. */
  sticky?: boolean;
  width?: string;
  mobileRole?: MobileRole;
  /** Shown under the header as a tooltip. For rules the reference left in footnotes. */
  hint?: string;
};

/**
 * A column WITHOUT its accessor.
 *
 * `get` is a function, and functions cannot cross the server/client boundary.
 * The toolbar only needs to know a column exists, what it is called and what it
 * can be filtered by — never how to read a value out of a row.
 */
export type ColumnMeta = Omit<ColumnDef<unknown>, "get">;

export const toColumnMeta = <Row,>(columns: ColumnDef<Row>[]): ColumnMeta[] =>
  columns.map(({ get: _get, ...rest }) => rest);

export type SortDirection = "asc" | "desc";

/**
 * The complete state of a table view. It lives in the URL, so a filtered,
 * sorted, paged view is a link someone can send to support.
 */
export type TableQuery = {
  search?: string;
  sort?: string;
  dir: SortDirection;
  page: number;
  size: number;
  /** ISO dates, inclusive of `from`, exclusive of `to`. */
  from?: string;
  to?: string;
  /** column key -> selected enum values */
  filters: Record<string, string[]>;
  /** Explicit visible set. Absent means "the defaults". */
  columns?: string[];
};

export type TableResult<Row> = {
  rows: Row[];
  total: number;
  /** Total ignoring search and filters — lets the empty state tell the two apart. */
  unfilteredTotal: number;
};

export const isMoney = (v: unknown): v is Money =>
  typeof v === "object" && v !== null && typeof (v as Money).minor === "bigint";
