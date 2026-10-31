import "server-only";
import { db } from "@/lib/db";
import { quoteEach } from "@/lib/providers/live-market-data";
import { markKey, markPosition } from "./mark";

/**
 * Live marks for open positions — the I/O half of lib/trading/mark.ts.
 *
 * One quote per distinct symbol (the whole crypto catalogue shares one venue
 * request), then each position is marked purely. A position whose symbol did
 * not answer is simply ABSENT from the map: display falls back to the last
 * stored mark, and a money decision refuses (see `floatingFromMarks`).
 */

export type Markable = {
  id: string;
  netVolumeMinor: bigint;
  averagePriceMinor: bigint;
  instrument: { symbol: string; priceScale: number; volumeScale: number; contractSize: bigint };
  /** The owning account's minor-unit scale — P&L is expressed in it. */
  accountScale: number;
};

export async function liveMarks(positions: Markable[]): Promise<Map<string, bigint>> {
  const marks = new Map<string, bigint>();
  if (!positions.length) return marks;
  const symbols = [...new Set(positions.map((p) => p.instrument.symbol))];
  const quotes = new Map((await quoteEach(symbols)).map((q) => [q.symbol, q]));
  for (const p of positions) {
    const q = quotes.get(p.instrument.symbol);
    if (!q) continue;
    const m = markPosition(
      p,
      { bidMinor: q.bid.minor, askMinor: q.ask.minor, scale: q.bid.scale ?? -1 },
      p.instrument,
      p.accountScale,
    );
    if (m !== null) marks.set(markKey(p.id, p.netVolumeMinor), m);
  }
  return marks;
}

/** The columns `liveMarks` needs, for a Prisma `select` on Position. */
export const MARKABLE_SELECT = {
  id: true,
  netVolumeMinor: true,
  averagePriceMinor: true,
  instrument: { select: { symbol: true, priceScale: true, volumeScale: true, contractSize: true } },
} as const;

/**
 * Marks for every open position on the given accounts, taken BEFORE a money
 * transaction so no network call holds a database lock. Inside the transaction
 * the caller re-reads the positions and applies these with `floatingFromMarks`,
 * which refuses if a position changed size in between.
 */
export async function marksForAccounts(accountIds: string[]): Promise<Map<string, bigint>> {
  const rows = await db.position.findMany({
    where: { accountId: { in: accountIds }, closedAt: null },
    select: { ...MARKABLE_SELECT, account: { select: { scale: true } } },
  });
  return liveMarks(rows.map((r) => ({ ...r, accountScale: r.account.scale })));
}
