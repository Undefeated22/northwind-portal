import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/dal";
import { parseQuery } from "@/lib/table/query";
import { toCsv } from "@/lib/table/render";
import { visibleColumns } from "@/lib/table/query";
import { REPORTS, type ReportKey } from "@/lib/reports/queries";
import {
  transactionColumns, orderColumns, positionColumns, leverageColumns,
} from "@/lib/reports/definitions";
import type { ColumnDef } from "@/lib/table/types";

/**
 * CSV export.
 *
 * It runs the SAME query the screen ran, with the same filters, the same sort
 * and the same visible columns — just without the page window. What you see is
 * what you get, which is not true of an export that quietly dumps everything.
 */

const COLUMNS: Record<ReportKey, ColumnDef<never>[]> = {
  transactions: transactionColumns as ColumnDef<never>[],
  orders: orderColumns as ColumnDef<never>[],
  positions: positionColumns as ColumnDef<never>[],
  leverage: leverageColumns as ColumnDef<never>[],
};

/** Bounded so one request cannot pull an unbounded table into memory. */
const MAX_ROWS = 10_000;

export async function GET(request: NextRequest, ctx: RouteContext<"/api/export/[report]">) {
  // Route handlers are NOT covered by proxy's matcher, and would not be safe if
  // they were — authorization belongs here, on the request itself.
  const session = await getSession();
  if (!session) return new NextResponse("Unauthorized", { status: 401 });

  const { report } = await ctx.params;
  if (!(report in REPORTS)) return new NextResponse("Unknown report", { status: 404 });

  const key = report as ReportKey;
  const query = parseQuery(Object.fromEntries(request.nextUrl.searchParams));
  const columns = visibleColumns(COLUMNS[key], query);

  // Same filters and sort, page window widened to the export cap.
  const result = await REPORTS[key]({ ...query, page: 1, size: MAX_ROWS });
  const csv = toCsv(columns, result.rows as never[]);

  const stamp = new Date().toISOString().slice(0, 10);
  const truncated = result.total > result.rows.length;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="northwind-${report}-${stamp}.csv"`,
      // Say so rather than silently handing over a partial file.
      ...(truncated && { "X-Export-Truncated": `${result.rows.length} of ${result.total}` }),
      "Cache-Control": "no-store",
    },
  });
}
