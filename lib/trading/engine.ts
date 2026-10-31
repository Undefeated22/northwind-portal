/**
 * The order engine's decisions. Pure: no clock read, no database, no feed —
 * `checks/engine.mts` exercises every rule here, and lib/trading/engine-run.ts
 * only persists what these functions decide.
 *
 * Every comparison is made on the side of the quote the client would actually
 * trade at: buying crosses the ASK, selling (and closing a long) hits the BID.
 */

export type Side = "BUY" | "SELL";
export type BookQuote = { bidMinor: bigint; askMinor: bigint };

/** The price an order on `side` executes at right now. */
export const executionPrice = (side: Side, q: BookQuote) => (side === "BUY" ? q.askMinor : q.bidMinor);

/**
 * Has a resting order's condition been met?
 *
 * - LIMIT BUY  — the ask has come down to the limit or below.
 * - LIMIT SELL — the bid has risen to the limit or above.
 * - STOP BUY   — the ask has risen to the stop or above (a breakout entry, or
 *                the protective buy on a short).
 * - STOP SELL  — the bid has fallen to the stop or below.
 *
 * Touching the level counts: a limit at 1.1000 is satisfied by an ask of 1.1000.
 */
export function orderTriggered(type: "LIMIT" | "STOP", side: Side, levelMinor: bigint, q: BookQuote): boolean {
  const p = executionPrice(side, q);
  if (type === "LIMIT") return side === "BUY" ? p <= levelMinor : p >= levelMinor;
  return side === "BUY" ? p >= levelMinor : p <= levelMinor;
}

/**
 * Which protective level, if any, the market has reached on an open position.
 *
 * A long closes by SELLING, so it is judged on the bid; a short closes by
 * BUYING, judged on the ask. If a gap puts the price through both levels at
 * once (only possible after a bad level edit) the stop loss wins — the engine
 * never books a take-profit the market did not offer last.
 */
export function protectionHit(
  netVolumeMinor: bigint,
  stopLossMinor: bigint | null,
  takeProfitMinor: bigint | null,
  q: BookQuote,
): "STOP_LOSS" | "TAKE_PROFIT" | null {
  if (netVolumeMinor === 0n) return null;
  const long = netVolumeMinor > 0n;
  const exit = long ? q.bidMinor : q.askMinor;
  if (stopLossMinor !== null && (long ? exit <= stopLossMinor : exit >= stopLossMinor)) return "STOP_LOSS";
  if (takeProfitMinor !== null && (long ? exit >= takeProfitMinor : exit <= takeProfitMinor)) return "TAKE_PROFIT";
  return null;
}

/** Margin level at which open positions are closed: equity ÷ used margin, in basis points. */
export const STOP_OUT_LEVEL_BPS = 5_000n; // 50%
/** Level below which the client is warned. */
export const MARGIN_CALL_LEVEL_BPS = 10_000n; // 100%

/** Equity as a share of used margin, in basis points. Null when nothing is held. */
export function marginLevelBps(equityMinor: bigint, usedMarginMinor: bigint): bigint | null {
  if (usedMarginMinor <= 0n) return null;
  // Floor toward −∞ is irrelevant here: a negative level is simply below every threshold.
  return (equityMinor * 10_000n) / usedMarginMinor;
}

export type StopOutCandidate = {
  id: string;
  /** Margin the position holds, in account minor units. */
  marginMinor: bigint;
  /** Live unrealised P&L, in account minor units. */
  markMinor: bigint;
};

/**
 * Which positions a stop-out closes, in order.
 *
 * Closes the position with the largest LOSS first, then re-measures — closing
 * converts that loss into balance (equity is unchanged) but releases its margin,
 * so the level rises. It stops as soon as the account is back at or above the
 * stop-out level, rather than liquidating everything.
 *
 * Ties close the larger margin first (it frees the most), then by id so the
 * plan is deterministic.
 */
export function stopOutPlan(balanceMinor: bigint, positions: StopOutCandidate[]): string[] {
  const open = [...positions].sort((a, b) =>
    a.markMinor !== b.markMinor ? (a.markMinor < b.markMinor ? -1 : 1)
    : a.marginMinor !== b.marginMinor ? (a.marginMinor > b.marginMinor ? -1 : 1)
    : a.id < b.id ? -1 : 1,
  );
  const equity = balanceMinor + open.reduce((n, p) => n + p.markMinor, 0n);
  let used = open.reduce((n, p) => n + p.marginMinor, 0n);
  const closing: string[] = [];
  for (const p of open) {
    const level = marginLevelBps(equity, used);
    if (level === null || level >= STOP_OUT_LEVEL_BPS) break;
    closing.push(p.id);
    used -= p.marginMinor;
  }
  return closing;
}

/**
 * When a DAY order lapses: the next 21:00 UTC daily rollover after it was
 * placed — the same boundary the session calendar uses. GTC orders lapse only
 * at an explicit `expiresAt`. IOC/FOK never rest, so they never reach here.
 */
export function expiryOf(timeInForce: string, placedAt: Date, expiresAt: Date | null): Date | null {
  if (expiresAt) return expiresAt;
  if (timeInForce !== "DAY") return null;
  const rollover = new Date(Date.UTC(placedAt.getUTCFullYear(), placedAt.getUTCMonth(), placedAt.getUTCDate(), 21));
  return rollover > placedAt ? rollover : new Date(rollover.getTime() + 86_400_000);
}

export const isExpired = (timeInForce: string, placedAt: Date, expiresAt: Date | null, now: Date) => {
  const at = expiryOf(timeInForce, placedAt, expiresAt);
  return at !== null && now >= at;
};
