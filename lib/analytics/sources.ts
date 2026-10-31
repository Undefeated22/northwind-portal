import "server-only";
import { db } from "@/lib/db";
import { liveMarks, MARKABLE_SELECT } from "@/lib/trading/live-marks";
import { markKey } from "@/lib/trading/mark";
import { marketData } from "@/lib/providers/live-market-data";
import { mockResearchProvider } from "@/lib/providers/research";

/**
 * THE WHITELIST.
 *
 * A metric's `sourceKey` is a key into this registry and nothing else. An
 * administrator picks from these; they never supply a query, a table name, a
 * column, or a URL.
 *
 * This is the whole security model for the analytics domain. If configuration
 * could carry a query, a settings form would become read access to every row in
 * the database — including password hashes and the audit trail.
 *
 * Every fetcher returns integer samples in the metric's own unit. No floats.
 */

export type Sample = { at: Date; value: bigint; bucket?: string; meta?: unknown };

export type SourceDef = {
  key: string;
  label: string;
  /** What it measures, shown to the administrator choosing it. */
  describes: string;
  unit: "MONEY_MINOR" | "COUNT" | "PERCENT_BPS" | "RATIO" | "DURATION_MS";
  /** True when the fetcher returns a series over time rather than one value. */
  series: boolean;
  fetch: (windowDays: number) => Promise<Sample[]>;
};

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Fill every day in the window so a gap reads as zero rather than as absent. */
function bucketByDay(rows: { at: Date; value: bigint }[], windowDays: number): Sample[] {
  const end = startOfDay(new Date());
  const buckets = new Map<number, bigint>();
  for (let i = windowDays - 1; i >= 0; i--) buckets.set(end.getTime() - i * DAY, 0n);
  for (const r of rows) {
    const key = startOfDay(r.at).getTime();
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0n) + r.value);
  }
  return [...buckets.entries()].map(([t, value]) => ({ at: new Date(t), value }));
}

/* ───────────────────────── internal sources ────────────────────────────── */

const INTERNAL: SourceDef[] = [
  {
    key: "internal.deposits.daily",
    label: "Deposits per day",
    describes: "Sum of DEPOSIT ledger entries, bucketed by day.",
    unit: "MONEY_MINOR",
    series: true,
    fetch: async (windowDays) => {
      const rows = await db.ledgerEntry.findMany({
        where: { kind: "DEPOSIT", createdAt: { gte: new Date(Date.now() - windowDays * DAY) } },
        select: { createdAt: true, amountMinor: true },
      });
      return bucketByDay(rows.map((r) => ({ at: r.createdAt, value: r.amountMinor })), windowDays);
    },
  },
  {
    key: "internal.withdrawals.daily",
    label: "Withdrawals per day",
    describes: "Sum of WITHDRAWAL ledger entries, bucketed by day. Reported positive.",
    unit: "MONEY_MINOR",
    series: true,
    fetch: async (windowDays) => {
      // Everything except rejected payouts.
      //
      // A rejected withdrawal writes a debit and, later, its reversal; counting
      // both made the reversal's day report a NEGATIVE amount withdrawn.
      // Filtering to COMPLETED fixed that by making the metric permanently
      // zero — a withdrawal transaction goes PENDING -> REJECTED or BROADCAST
      // and never reaches COMPLETED at all. Excluding REJECTED drops both legs
      // of a payout that did not happen and keeps the ones that did.
      const rows = await db.ledgerEntry.findMany({
        where: {
          kind: "WITHDRAWAL",
          createdAt: { gte: new Date(Date.now() - windowDays * DAY) },
          transaction: { status: { not: "REJECTED" } },
        },
        select: { createdAt: true, amountMinor: true },
      });
      return bucketByDay(rows.map((r) => ({ at: r.createdAt, value: -r.amountMinor })), windowDays);
    },
  },
  {
    key: "internal.registrations.daily",
    label: "Registrations per day",
    describes: "New client accounts created, bucketed by day.",
    unit: "COUNT",
    series: true,
    fetch: async (windowDays) => {
      const rows = await db.user.findMany({
        where: { createdAt: { gte: new Date(Date.now() - windowDays * DAY) } },
        select: { createdAt: true },
      });
      return bucketByDay(rows.map((r) => ({ at: r.createdAt, value: 1n })), windowDays);
    },
  },
  {
    key: "internal.equity.total",
    label: "Total client equity",
    describes: "Ledger balance plus floating P&L across live accounts; demo excluded. A single figure.",
    unit: "MONEY_MINOR",
    series: false,
    fetch: async () => {
      // Live accounts only. Demo capital is a real ledger credit, so an
      // unfiltered sum reported invented money as client equity — the same leak
      // the client dashboard had.
      const [balance, open] = await Promise.all([
        db.ledgerEntry.aggregate({
          where: { account: { kind: { not: "DEMO" } } },
          _sum: { amountMinor: true },
        }),
        db.position.findMany({
          where: { closedAt: null, account: { kind: { not: "DEMO" } } },
          select: { ...MARKABLE_SELECT, unrealisedPnlMinor: true, account: { select: { scale: true } } },
        }),
      ]);
      // Client equity is marked live, like every other equity figure.
      const marks = await liveMarks(open.map((p) => ({ ...p, accountScale: p.account.scale })));
      const floating = open.reduce((n, p) => n + (marks.get(markKey(p.id, p.netVolumeMinor)) ?? p.unrealisedPnlMinor), 0n);
      return [{
        at: new Date(),
        value: (balance._sum.amountMinor ?? 0n) + floating,
      }];
    },
  },
  {
    key: "internal.kyc.completion",
    label: "Verification completion rate",
    describes: "Approved cases over all cases, in basis points.",
    unit: "PERCENT_BPS",
    series: false,
    fetch: async () => {
      const [approved, total] = await Promise.all([
        db.kycCase.count({ where: { status: "APPROVED" } }),
        db.kycCase.count(),
      ]);
      return [{ at: new Date(), value: total ? BigInt(Math.round((approved / total) * 10_000)) : 0n }];
    },
  },
  {
    key: "internal.exposure.by_asset_class",
    label: "Exposure by asset class",
    describes: "Used margin on open positions, grouped by the instrument's asset class.",
    unit: "MONEY_MINOR",
    series: false,
    fetch: async () => {
      const rows = await db.position.findMany({
        where: { closedAt: null },
        select: { marginMinor: true, instrument: { select: { assetClass: true } } },
      });
      const byClass = new Map<string, bigint>();
      for (const r of rows) {
        const k = r.instrument.assetClass;
        byClass.set(k, (byClass.get(k) ?? 0n) + r.marginMinor);
      }
      const at = new Date();
      return [...byClass.entries()].map(([bucket, value]) => ({ at, value, bucket }));
    },
  },
  {
    key: "internal.orders.daily",
    label: "Orders placed per day",
    describes: "Count of orders by the day they were placed.",
    unit: "COUNT",
    series: true,
    fetch: async (windowDays) => {
      const rows = await db.order.findMany({
        where: { placedAt: { gte: new Date(Date.now() - windowDays * DAY) } },
        select: { placedAt: true },
      });
      return bucketByDay(rows.map((r) => ({ at: r.placedAt, value: 1n })), windowDays);
    },
  },
  {
    key: "internal.withdrawals.pending",
    label: "Payouts awaiting approval",
    describes: "Count of withdrawals in PENDING or IN_REVIEW. An operational queue depth.",
    unit: "COUNT",
    series: false,
    fetch: async () => [{
      at: new Date(),
      value: BigInt(await db.withdrawal.count({ where: { status: { in: ["PENDING", "IN_REVIEW"] } } })),
    }],
  },
];

/* ───────────────────── platform / vendor sources ───────────────────────── */

const PLATFORM: SourceDef[] = [
  {
    key: "market.eurusd.close",
    label: "EURUSD closing price",
    describes: "Daily close from the market data feed.",
    unit: "RATIO",
    series: true,
    fetch: async (windowDays) => {
      const to = new Date();
      const from = new Date(to.getTime() - windowDays * DAY);
      const bars = await marketData.getCandles("EURUSD", "D1", from, to, { limit: windowDays });
      return bars.bars.map((b) => ({ at: new Date(b.time), value: b.close, meta: { digits: bars.digits } }));
    },
  },
  {
    key: "market.xauusd.close",
    label: "Gold closing price",
    describes: "Daily close for XAUUSD from the market data feed.",
    unit: "RATIO",
    series: true,
    fetch: async (windowDays) => {
      const to = new Date();
      const from = new Date(to.getTime() - windowDays * DAY);
      const bars = await marketData.getCandles("XAUUSD", "D1", from, to, { limit: windowDays });
      return bars.bars.map((b) => ({ at: new Date(b.time), value: b.close, meta: { digits: bars.digits } }));
    },
  },
  {
    key: "market.spread.majors",
    label: "Average spread on majors",
    describes: "Current spread in points across the major pairs, from the feed.",
    unit: "COUNT",
    series: false,
    fetch: async () => {
      const quotes = await marketData.getQuotes(["EURUSD", "GBPUSD", "USDJPY"]);
      const at = new Date();
      return quotes.map((q) => ({ at, value: BigInt(q.spreadPoints), bucket: q.symbol }));
    },
  },
  {
    key: "research.ideas.by_direction",
    label: "Analyst ideas by direction",
    describes: "Open research ideas grouped into long, short and neutral.",
    unit: "COUNT",
    series: false,
    fetch: async () => {
      const page = await mockResearchProvider.getIdeas({ userId: "analytics" }, { limit: 100 });
      const byDir = new Map<string, bigint>();
      for (const i of page.items) byDir.set(i.direction, (byDir.get(i.direction) ?? 0n) + 1n);
      const at = new Date();
      return [...byDir.entries()].map(([bucket, value]) => ({ at, value, bucket }));
    },
  },
  {
    key: "broker.open_positions",
    label: "Open positions",
    // The broker adapter answers per account and per principal, so a
    // house-wide count comes from the position book rather than from it.
    describes: "Count of positions open across every account.",
    unit: "COUNT",
    series: false,
    fetch: async () => [{
      at: new Date(),
      value: BigInt(await db.position.count({ where: { closedAt: null } })),
    }],
  },
];

export const SOURCES: SourceDef[] = [...INTERNAL, ...PLATFORM];

const BY_KEY = new Map(SOURCES.map((s) => [s.key, s]));

/** Resolve a source key. Returns undefined for anything not on the whitelist. */
export const getSource = (key: string): SourceDef | undefined => BY_KEY.get(key);

export const sourcesFor = (source: string): SourceDef[] =>
  source === "INTERNAL"
    ? INTERNAL
    : PLATFORM.filter((p) =>
        source === "MARKET_FEED" ? p.key.startsWith("market.")
        : source === "RESEARCH_FEED" ? p.key.startsWith("research.")
        : p.key.startsWith("broker."),
      );
