import "server-only";
import { db } from "@/lib/db";
import { liveMarks, MARKABLE_SELECT } from "@/lib/trading/live-marks";
import { markKey } from "@/lib/trading/mark";
import { requireSession } from "@/lib/auth/dal";
import type { ColumnType, TableQuery, TableResult } from "@/lib/table/types";
import {
  transactionColumns, orderColumns, leverageColumns,
  type TransactionRow, type OrderRow, type PositionRow, type LeverageRow,
} from "./definitions";

/**
 * Server-side sort, filter and paging from row one.
 *
 * Every query is scoped by `session.userId` at the data layer, so a report can
 * never surface another client's rows regardless of what is in the URL.
 */

type Where = Record<string, unknown>;

/** Date range applied to whichever column that report treats as its timeline. */
function dateWhere(field: string, q: TableQuery): Where {
  if (!q.from && !q.to) return {};
  const gte = q.from ? new Date(q.from) : undefined;
  // `to` is inclusive of the whole day the user picked.
  const lt = q.to ? new Date(new Date(q.to).getTime() + 86_400_000) : undefined;
  return { [field]: { ...(gte && { gte }), ...(lt && { lt }) } };
}

/**
 * Filters from the URL, kept to the values the column itself declares.
 *
 * The query string is untrusted: an unknown value (`?status=BOGUS`) used to go
 * straight into the WHERE, the database rejected it as not a member of the
 * enum, and the report crashed into its error boundary. Unknown values are now
 * dropped, so a hand-edited link degrades to "no such filter".
 */
function enumWhere(q: TableQuery, map: Record<string, string>, columns: readonly { key: string; type: ColumnType }[]): Where {
  const where: Where = {};
  for (const [key, values] of Object.entries(q.filters)) {
    const field = map[key];
    const type = columns.find((c) => c.key === key)?.type;
    if (!field || type?.kind !== "enum") continue;
    const allowed = new Set(type.options.map((o) => o.value));
    const kept = values.filter((v) => allowed.has(v));
    if (kept.length) where[field] = { in: kept };
  }
  return where;
}

/**
 * A sort key maps to a scalar column, or to a path through a relation.
 *
 * "symbol" used to map to the scalar `instrumentId`, so sorting by Symbol
 * ordered rows by an opaque cuid — the arrow moved, the order changed, and the
 * result was meaningless. A dotted path emits a nested orderBy instead.
 */
function orderBy(q: TableQuery, map: Record<string, string>, fallback: string) {
  const field = (q.sort && map[q.sort]) || fallback;
  const [head, tail] = field.split(".");
  return tail ? { [head]: { [tail]: q.dir } } : { [head]: q.dir };
}

// ── transactions ──────────────────────────────────────────────────────────
const TX_SORT = { reference: "reference", kind: "kind", status: "status", createdAt: "createdAt" };
const TX_FILTER = { kind: "kind", status: "status" };

export async function getTransactions(q: TableQuery): Promise<TableResult<TransactionRow>> {
  const { userId } = await requireSession();
  const scope = { userId };
  const where = {
    ...scope,
    ...dateWhere("createdAt", q),
    ...enumWhere(q, TX_FILTER, transactionColumns),
    ...(q.search ? { reference: { contains: q.search, mode: "insensitive" as const } } : {}),
  };

  const [rows, total, unfilteredTotal] = await Promise.all([
    db.transaction.findMany({
      where,
      orderBy: orderBy(q, TX_SORT, "createdAt"),
      skip: (q.page - 1) * q.size,
      take: q.size,
      select: {
        id: true, reference: true, kind: true, status: true, createdAt: true,
        legs: { select: { amountMinor: true, account: { select: { number: true } } } },
        // The rail behind the movement, for the asset/network column. A
        // transaction has at most one of these.
        deposit: { select: { asset: true, network: true, amountMinor: true, account: { select: { number: true } } } },
        withdrawal: { select: { asset: true, network: true, amountMinor: true, account: { select: { number: true } } } },
      },
    }),
    db.transaction.count({ where }),
    db.transaction.count({ where: scope }),
  ]);

  return {
    rows: rows.map((t) => {
      const rail = t.deposit ?? t.withdrawal ?? null;
      // "Settled" means money moved and stayed moved. A rejected withdrawal now
      // carries four legs that net to zero — the debit and its reversal — so
      // counting legs alone put it back on the exact "+0.00" display this code
      // was written to remove. A pending one has no legs; both should show what
      // was requested, with the status column telling them apart.
      const legNet = t.legs.reduce((n, e) => n + e.amountMinor, 0n);
      const settled = t.legs.length > 0 && !(legNet === 0n && (t.deposit || t.withdrawal));
      return {
        id: t.id,
        reference: t.reference,
        kind: t.kind,
        status: t.status,
        createdAt: t.createdAt,
        // The amount is the sum of the legs — a transaction has no column of
        // its own. A withdrawal that has not been approved yet HAS no legs, and
        // showing that as "+0.00" read as a settled movement of nothing. Until
        // it settles, the rail's own figure is shown, negated, as the amount
        // that will leave.
        amountMinor: settled
          ? legNet
          : t.withdrawal ? -t.withdrawal.amountMinor : (t.deposit?.amountMinor ?? 0n),
        settled,
        accountNumber: t.legs[0]?.account.number ?? rail?.account.number ?? null,
        rail: rail ? `${rail.asset} · ${rail.network}` : null,
      };
    }),
    total,
    unfilteredTotal,
  };
}

// ── orders ────────────────────────────────────────────────────────────────
const ORDER_SORT = { symbol: "instrument.symbol", side: "side", type: "type", status: "status", volume: "requestedVolumeMinor", placedAt: "placedAt", closedAt: "closedAt" };
const ORDER_FILTER = { side: "side", type: "type", status: "status", origin: "origin" };

export async function getOrders(q: TableQuery): Promise<TableResult<OrderRow>> {
  const { userId } = await requireSession();
  const scope = { account: { userId } };
  const where = {
    ...scope,
    ...dateWhere("placedAt", q),
    ...enumWhere(q, ORDER_FILTER, orderColumns),
    ...(q.search ? { instrument: { symbol: { contains: q.search.toUpperCase() } } } : {}),
  };

  const [rows, total, unfilteredTotal] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: orderBy(q, ORDER_SORT, "placedAt"),
      skip: (q.page - 1) * q.size,
      take: q.size,
      select: {
        id: true, side: true, type: true, status: true,
        requestedVolumeMinor: true, filledVolumeMinor: true, limitPriceMinor: true, stopPriceMinor: true,
        origin: true, statusReason: true, placedAt: true, closedAt: true,
        instrument: { select: { symbol: true, priceScale: true } },
        account: { select: { number: true } },
        trades: { select: { executedPriceMinor: true }, orderBy: { executedAt: "asc" }, take: 1 },
      },
    }),
    db.order.count({ where }),
    db.order.count({ where: scope }),
  ]);

  return {
    rows: rows.map((o) => ({
      id: o.id, symbol: o.instrument.symbol, side: o.side, type: o.type, status: o.status,
      requestedVolumeMinor: o.requestedVolumeMinor, filledVolumeMinor: o.filledVolumeMinor,
      priceMinor: o.trades[0]?.executedPriceMinor ?? o.limitPriceMinor ?? o.stopPriceMinor,
      priceScale: o.instrument.priceScale, origin: o.origin, statusReason: o.statusReason,
      placedAt: o.placedAt, closedAt: o.closedAt, accountNumber: o.account.number,
    })),
    total,
    unfilteredTotal,
  };
}

// ── positions ─────────────────────────────────────────────────────────────
const POS_SORT = { symbol: "instrument.symbol", volume: "netVolumeMinor", pnl: "unrealisedPnlMinor", margin: "marginMinor", openedAt: "openedAt" };

export async function getPositions(q: TableQuery): Promise<TableResult<PositionRow>> {
  const { userId } = await requireSession();
  // Open positions only — a closed position is history, and history is Orders.
  const scope = { account: { userId }, closedAt: null };
  const where = {
    ...scope,
    ...dateWhere("openedAt", q),
    ...(q.search ? { instrument: { symbol: { contains: q.search.toUpperCase() } } } : {}),
  };

  const [rows, total, unfilteredTotal] = await Promise.all([
    db.position.findMany({
      where,
      orderBy: orderBy(q, POS_SORT, "openedAt"),
      skip: (q.page - 1) * q.size,
      take: q.size,
      select: {
        ...MARKABLE_SELECT,
        unrealisedPnlMinor: true, marginMinor: true, openedAt: true,
        stopLossMinor: true, takeProfitMinor: true,
        account: { select: { number: true, scale: true } },
      },
    }),
    db.position.count({ where }),
    db.position.count({ where: scope }),
  ]);
  // Unrealised P&L at the live quote; the stored mark only where a venue did not answer.
  const marks = await liveMarks(rows.map((p) => ({ ...p, accountScale: p.account.scale })));

  return {
    rows: rows.map((p) => ({
      id: p.id, symbol: p.instrument.symbol, netVolumeMinor: p.netVolumeMinor,
      averagePriceMinor: p.averagePriceMinor, priceScale: p.instrument.priceScale,
      unrealisedPnlMinor: marks.get(markKey(p.id, p.netVolumeMinor)) ?? p.unrealisedPnlMinor, marginMinor: p.marginMinor,
      stopLossMinor: p.stopLossMinor, takeProfitMinor: p.takeProfitMinor,
      openedAt: p.openedAt, accountNumber: p.account.number,
    })),
    total,
    unfilteredTotal,
  };
}

// ── leverage requests ─────────────────────────────────────────────────────
const LEV_SORT = { status: "status", submittedAt: "submittedAt", processedAt: "processedAt" };
const LEV_FILTER = { status: "status" };

export async function getLeverageRequests(q: TableQuery): Promise<TableResult<LeverageRow>> {
  const { userId } = await requireSession();
  const scope = { userId };
  const where = { ...scope, ...dateWhere("submittedAt", q), ...enumWhere(q, LEV_FILTER, leverageColumns) };

  const [rows, total, unfilteredTotal] = await Promise.all([
    db.leverageRequest.findMany({
      where,
      orderBy: orderBy(q, LEV_SORT, "submittedAt"),
      skip: (q.page - 1) * q.size,
      take: q.size,
      select: {
        id: true, status: true, originalLeverage: true, requestedLeverage: true,
        submittedAt: true, processedAt: true, reason: true,
        account: { select: { number: true } },
      },
    }),
    db.leverageRequest.count({ where }),
    db.leverageRequest.count({ where: scope }),
  ]);

  return {
    rows: rows.map((l) => ({
      id: l.id, status: l.status, originalLeverage: l.originalLeverage,
      requestedLeverage: l.requestedLeverage, submittedAt: l.submittedAt,
      processedAt: l.processedAt, reason: l.reason, accountNumber: l.account.number,
    })),
    total,
    unfilteredTotal,
  };
}

/** For CSV export: the same query, without the page window. */
export const REPORTS = {
  transactions: getTransactions,
  orders: getOrders,
  positions: getPositions,
  leverage: getLeverageRequests,
} as const;

export type ReportKey = keyof typeof REPORTS;
