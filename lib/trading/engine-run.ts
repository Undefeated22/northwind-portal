import "server-only";
import { db } from "@/lib/db";
import { quoteEach } from "@/lib/providers/live-market-data";
import type { Quote } from "@/lib/providers/market-data";
import {
  executionPrice, isExpired, marginLevelBps, orderTriggered, protectionHit, stopOutPlan,
  MARGIN_CALL_LEVEL_BPS, STOP_OUT_LEVEL_BPS, type BookQuote,
} from "./engine";
import { persistFill, moneyText, priceText } from "./execute";
import { applyFill } from "./position";
import { floatingFromMarks, markKey } from "./mark";
import { liveMarks, MARKABLE_SELECT } from "./live-marks";
import { lots } from "./margin";

/**
 * One pass of the order engine. Persists what lib/trading/engine.ts decides.
 *
 *   1. expire  — DAY / dated orders past their expiry
 *   2. trigger — WORKING limit and stop orders whose level the live quote reached
 *   3. protect — open positions whose stop loss or take profit was hit
 *   4. stop out — accounts whose margin level fell below 50%
 *
 * Safe to run concurrently with itself and with clients trading: every action
 * CLAIMS its row inside its own transaction (an order must still be WORKING, a
 * position must still be open at the size that was judged) and does nothing if
 * the claim fails. Nothing is decided on a closed session or a missing quote.
 */

type Book = Map<string, BookQuote>;

const SELECT_ACCOUNT = { id: true, number: true, currency: true, scale: true, leverage: true, status: true, userId: true } as const;
const SELECT_INSTRUMENT = { id: true, symbol: true, priceScale: true, volumeScale: true, contractSize: true, quoteCurrency: true } as const;
const SELECT_HELD = { id: true, netVolumeMinor: true, averagePriceMinor: true, marginMinor: true } as const;

export type EngineReport = {
  expired: number; filled: number; rejected: number; protected: number; stoppedOut: number; marginCalls: number;
  errors: string[];
};

async function book(symbols: string[]): Promise<Book> {
  const quotes: Quote[] = await quoteEach([...new Set(symbols)]);
  // A closed session's quote is frozen at the close: nothing triggers on it.
  return new Map(quotes.filter((q) => q.sessionOpen).map((q) => [q.symbol, { bidMinor: q.bid.minor, askMinor: q.ask.minor }]));
}

async function notify(tx: Parameters<Parameters<typeof db.$transaction>[0]>[0], userId: string, title: string, body: string) {
  await tx.notification.create({ data: { userId, channel: "TRADING", title, body, actionUrl: "/app/reports/orders" } });
}

export async function runEngine(now = new Date()): Promise<EngineReport> {
  const report: EngineReport = { expired: 0, filled: 0, rejected: 0, protected: 0, stoppedOut: 0, marginCalls: 0, errors: [] };
  const fail = (what: string, e: unknown) => report.errors.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);

  /* 1 ── expire ------------------------------------------------------------ */
  const working = await db.order.findMany({
    where: { status: "WORKING" },
    select: {
      id: true, side: true, type: true, requestedVolumeMinor: true, limitPriceMinor: true, stopPriceMinor: true,
      stopLossMinor: true, takeProfitMinor: true, timeInForce: true, placedAt: true, expiresAt: true,
      account: { select: SELECT_ACCOUNT }, instrument: { select: SELECT_INSTRUMENT },
    },
  });
  const live = [];
  for (const o of working) {
    if (!isExpired(o.timeInForce, o.placedAt, o.expiresAt, now)) { live.push(o); continue; }
    try {
      await db.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({
          where: { id: o.id, status: "WORKING" },
          data: { status: "EXPIRED", closedAt: now, statusReason: `Expired (${o.timeInForce}) without reaching its level.` },
        });
        if (claimed.count === 1) {
          await notify(tx, o.account.userId, "Order expired",
            `${o.side === "BUY" ? "Buy" : "Sell"} ${lots(o.requestedVolumeMinor, o.instrument.volumeScale)} ${o.instrument.symbol} expired unfilled.`);
          report.expired++;
        }
      });
    } catch (e) { fail(`expire ${o.id}`, e); }
  }

  /* 2 ── trigger ----------------------------------------------------------- */
  const protectedPositions = await db.position.findMany({
    where: { closedAt: null, OR: [{ stopLossMinor: { not: null } }, { takeProfitMinor: { not: null } }] },
    select: {
      ...SELECT_HELD, stopLossMinor: true, takeProfitMinor: true,
      account: { select: SELECT_ACCOUNT }, instrument: { select: SELECT_INSTRUMENT },
    },
  });
  const quotes = await book([...live.map((o) => o.instrument.symbol), ...protectedPositions.map((p) => p.instrument.symbol)]);

  const due = live.filter((o) => {
    const q = quotes.get(o.instrument.symbol);
    const level = o.type === "LIMIT" ? o.limitPriceMinor : o.stopPriceMinor;
    return q && level !== null && (o.type === "LIMIT" || o.type === "STOP") && orderTriggered(o.type, o.side, level, q);
  });
  // Live marks for every account that has something due, taken once, outside
  // any transaction — a triggered order that adds exposure faces the same
  // live free-margin test a client's market order does.
  const dueAccounts = [...new Set(due.map((o) => o.account.id))];
  const marks = dueAccounts.length ? await marksFor(dueAccounts) : new Map<string, bigint>();

  for (const o of due) {
    const q = quotes.get(o.instrument.symbol)!;
    const price = executionPrice(o.side, q);
    try {
      await db.$transaction(async (tx) => {
        const account = await tx.tradingAccount.findUnique({
          where: { id: o.account.id },
          select: {
            ...SELECT_ACCOUNT,
            ledgerEntries: { select: { amountMinor: true } },
            positions: { where: { closedAt: null }, select: { ...SELECT_HELD, instrumentId: true } },
          },
        });
        if (!account) return;
        const reject = async (reason: string) => {
          const claimed = await tx.order.updateMany({
            where: { id: o.id, status: "WORKING" },
            data: { status: "REJECTED", closedAt: now, statusReason: reason },
          });
          if (claimed.count === 1) {
            await notify(tx, account.userId, "Order rejected", `${o.instrument.symbol}: ${reason}`);
            report.rejected++;
          }
        };
        if (account.status !== "ACTIVE") return reject(`Account ${account.number} is ${account.status.toLowerCase()}.`);

        const existing = account.positions.find((x) => x.instrumentId === o.instrument.id) ?? null;
        const outcome = applyFill(existing, { side: o.side, volumeMinor: o.requestedVolumeMinor, priceMinor: price }, o.instrument, account.leverage, account.scale);
        const additional = outcome.marginMinor - (existing?.marginMinor ?? 0n);
        if (additional > 0n) {
          const floating = floatingFromMarks(account.positions, marks);
          if (floating === null) return; // unpriced: leave it WORKING, try next pass
          const balance = account.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
          const used = account.positions.reduce((n, x) => n + x.marginMinor, 0n);
          const free = balance + floating - used;
          if (additional > free) {
            return reject(`Not enough free margin when it triggered: needed ${moneyText(additional, account.scale)}, ${moneyText(free, account.scale)} free.`);
          }
        }

        // Claim it. A concurrent pass or a client cancel that got there first wins.
        const claimed = await tx.order.updateMany({
          where: { id: o.id, status: "WORKING" },
          data: { status: "FILLED", filledVolumeMinor: o.requestedVolumeMinor, closedAt: now },
        });
        if (claimed.count !== 1) return;

        await persistFill(tx, {
          account, instrument: o.instrument, existing, side: o.side, volumeMinor: o.requestedVolumeMinor,
          priceMinor: price, orderId: o.id, outcome,
          protection: { stopLossMinor: o.stopLossMinor, takeProfitMinor: o.takeProfitMinor },
        });
        await notify(tx, account.userId, `${o.type === "LIMIT" ? "Limit" : "Stop"} order filled`,
          `${o.side === "BUY" ? "Bought" : "Sold"} ${lots(o.requestedVolumeMinor, o.instrument.volumeScale)} ${o.instrument.symbol} at ${priceText(price, o.instrument.priceScale)}.`);
        report.filled++;
      });
    } catch (e) { fail(`trigger ${o.id}`, e); }
  }

  /* 3 ── protect ----------------------------------------------------------- */
  for (const p of protectedPositions) {
    const q = quotes.get(p.instrument.symbol);
    if (!q) continue;
    const hit = protectionHit(p.netVolumeMinor, p.stopLossMinor, p.takeProfitMinor, q);
    if (!hit) continue;
    try {
      const closed = await closePosition(p.id, p.netVolumeMinor, hit, q, now);
      if (closed) report.protected++;
    } catch (e) { fail(`protect ${p.id}`, e); }
  }

  /* 4 ── stop out ---------------------------------------------------------- */
  const exposed = await db.tradingAccount.findMany({
    where: { positions: { some: { closedAt: null } } },
    select: {
      id: true, scale: true, userId: true, number: true,
      ledgerEntries: { select: { amountMinor: true } },
      positions: { where: { closedAt: null }, select: { ...MARKABLE_SELECT, marginMinor: true } },
    },
  });
  if (exposed.length) {
    const accountMarks = await liveMarks(exposed.flatMap((a) => a.positions.map((p) => ({ ...p, accountScale: a.scale }))));
    const stopQuotes = await book(exposed.flatMap((a) => a.positions.map((p) => p.instrument.symbol)));
    for (const a of exposed) {
      const priced = a.positions.map((p) => ({ p, mark: accountMarks.get(markKey(p.id, p.netVolumeMinor)) }));
      // An account with any unpriced position is not judged — closing someone
      // out needs every loss counted, and a missing mark could be hiding a profit.
      if (priced.some((x) => x.mark === undefined)) continue;
      const balance = a.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
      const equity = balance + priced.reduce((n, x) => n + x.mark!, 0n);
      const used = a.positions.reduce((n, p) => n + p.marginMinor, 0n);
      const level = marginLevelBps(equity, used);
      if (level === null) continue;
      if (level < MARGIN_CALL_LEVEL_BPS && level >= STOP_OUT_LEVEL_BPS) report.marginCalls++;
      if (level >= STOP_OUT_LEVEL_BPS) continue;

      const plan = stopOutPlan(balance, priced.map(({ p, mark }) => ({ id: p.id, marginMinor: p.marginMinor, markMinor: mark! })));
      for (const id of plan) {
        const p = a.positions.find((x) => x.id === id)!;
        const q = stopQuotes.get(p.instrument.symbol);
        if (!q) break; // its market is shut: stop here rather than skip ahead
        try {
          const closed = await closePosition(p.id, p.netVolumeMinor, "STOP_OUT", q, now,
            `Margin level fell to ${(Number(level) / 100).toFixed(1)}%, below the ${Number(STOP_OUT_LEVEL_BPS) / 100}% stop-out level.`);
          if (closed) report.stoppedOut++;
        } catch (e) { fail(`stop-out ${p.id}`, e); }
      }
    }
  }

  return report;
}

async function marksFor(accountIds: string[]) {
  const rows = await db.position.findMany({
    where: { accountId: { in: accountIds }, closedAt: null },
    select: { ...MARKABLE_SELECT, account: { select: { scale: true } } },
  });
  return liveMarks(rows.map((r) => ({ ...r, accountScale: r.account.scale })));
}

/**
 * Close a whole position at the market, as an engine-raised order. Claims the
 * position at the size it was judged at; returns false if it moved first.
 */
async function closePosition(
  positionId: string,
  judgedNetVolume: bigint,
  origin: "STOP_LOSS" | "TAKE_PROFIT" | "STOP_OUT",
  q: BookQuote,
  now: Date,
  reason?: string,
): Promise<boolean> {
  return db.$transaction(async (tx) => {
    const p = await tx.position.findFirst({
      where: { id: positionId, closedAt: null, netVolumeMinor: judgedNetVolume },
      select: {
        ...SELECT_HELD, stopLossMinor: true, takeProfitMinor: true,
        account: { select: SELECT_ACCOUNT }, instrument: { select: SELECT_INSTRUMENT },
      },
    });
    if (!p) return false;
    const side = p.netVolumeMinor > 0n ? "SELL" : "BUY";
    const volume = p.netVolumeMinor > 0n ? p.netVolumeMinor : -p.netVolumeMinor;
    const price = executionPrice(side, q);
    const label = origin === "STOP_LOSS" ? "Stop loss" : origin === "TAKE_PROFIT" ? "Take profit" : "Stop-out";

    // Claim: only one closer per position. The update matches the judged size,
    // so a concurrent fill that resized it makes this a no-op.
    const claimed = await tx.position.updateMany({
      where: { id: p.id, closedAt: null, netVolumeMinor: judgedNetVolume },
      data: { updatedAt: now },
    });
    if (claimed.count !== 1) return false;

    const order = await tx.order.create({
      data: {
        accountId: p.account.id, instrumentId: p.instrument.id, side, type: "MARKET", status: "FILLED",
        requestedVolumeMinor: volume, filledVolumeMinor: volume, closedAt: now, timeInForce: "IOC",
        origin, statusReason: reason ?? `${label} at ${priceText(origin === "STOP_LOSS" ? p.stopLossMinor! : origin === "TAKE_PROFIT" ? p.takeProfitMinor! : price, p.instrument.priceScale)} reached.`,
      },
      select: { id: true },
    });
    const outcome = await persistFill(tx, {
      account: p.account, instrument: p.instrument, existing: p, side, volumeMinor: volume, priceMinor: price, orderId: order.id,
    });
    await tx.notification.create({
      data: {
        userId: p.account.userId, channel: "TRADING", title: `${label}: ${p.instrument.symbol} closed`,
        body: `${lots(volume, p.instrument.volumeScale)} ${p.instrument.symbol} closed at ${priceText(price, p.instrument.priceScale)}. ` +
          `Realised ${moneyText(outcome.realisedPnlMinor, p.account.scale)} ${p.account.currency}.${reason ? ` ${reason}` : ""}`,
        actionUrl: "/app/reports/orders",
      },
    });
    return true;
  });
}

/* ----------------------------------------------------------- scheduling */

let running: Promise<EngineReport> | null = null;
let lastRun = 0;
/** Minimum gap between opportunistic runs on one server instance. */
const MIN_GAP_MS = 5_000;

/**
 * Run the engine unless it ran on this instance moments ago or is running now.
 * Called from the live stream on every tick — whenever anyone is watching
 * prices, orders are checked every few seconds — and from the cron endpoint.
 */
export function maybeRunEngine(force = false): Promise<EngineReport> | null {
  if (running) return running;
  if (!force && Date.now() - lastRun < MIN_GAP_MS) return null;
  lastRun = Date.now();
  running = runEngine().finally(() => { running = null; });
  return running;
}
