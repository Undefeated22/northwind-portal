import "server-only";
import { db } from "@/lib/db";
import { createMockMarketData, MOCK_EPOCH_MS } from "@/lib/providers/market-data";
import { modelledSymbols, quotableSymbols, quoteEach } from "@/lib/providers/live-market-data";

/**
 * The live market feed.
 *
 * The provider that renders on the SERVER is pinned to a fixed epoch and must
 * stay that way: a price differing between the server render and hydration
 * mismatches every figure on screen, and checks/determinism.mts fails if anyone
 * reintroduces an ambient clock there.
 *
 * Streaming happens AFTER hydration, over its own route, so it can read a real
 * clock without touching that guarantee. That separation is the whole design.
 */

export type FeedSettings = {
  bars: number;
  timeframe: string;
  refreshMs: number;
  streaming: boolean;
  driftBps: number;
  volatilityBps: number;
};

export const FEED_DEFAULTS: FeedSettings = {
  bars: 120, timeframe: "H1", refreshMs: 2000, streaming: true, driftBps: 0, volatilityBps: 12,
};

/** Bounds that protect the server from a setting, not the other way round. */
export const FEED_LIMITS = {
  bars: { min: 20, max: 500 },
  refreshMs: { min: 1_000, max: 60_000 },
  driftBps: { min: -50, max: 50 },
  volatilityBps: { min: 0, max: 200 },
  timeframes: ["M5", "M15", "H1", "H4", "D1"] as const,
};

export async function getFeedSettings(): Promise<FeedSettings> {
  const row = await db.marketFeedSetting.findUnique({ where: { id: "singleton" } });
  if (!row) return FEED_DEFAULTS;
  return {
    bars: row.bars,
    timeframe: row.timeframe,
    refreshMs: row.refreshMs,
    streaming: row.streaming,
    driftBps: row.driftBps,
    volatilityBps: row.volatilityBps,
  };
}

export type Tick = {
  symbol: string;
  bidMinor: string;
  askMinor: string;
  scale: number;
  spreadPoints: number;
  at: number;
};

/**
 * One frame of the stream.
 *
 * The simulated provider is a pure function of its clock, so advancing that
 * clock is what makes it move — the same function the chart already renders
 * from, read at a later instant. Drift and volatility shift that instant rather
 * than inventing a second price model, so the streamed price and the charted
 * price can never disagree about what the feed says.
 */
export async function readTicks(requested: string[], settings: FeedSettings, nowMs: number): Promise<Tick[]> {
  // A delisted coin awaiting the next sync is skipped, not allowed to fail the frame.
  const symbols = await quotableSymbols(requested);
  // Advance FROM the mock's own epoch, not from wall-clock milliseconds.
  //
  // The mock clamps a non-crypto instrument to the last open minute when the
  // effective time falls in a closed session, so multiplying real epoch millis
  // threw FX, metals and indices into the weekend and froze them: BTCUSD moved
  // and nothing else did. The epoch is a Thursday 09:00 UTC, and the session
  // break starts at 21:00, so staying inside 700 minutes of it keeps every
  // instrument open.
  const OPEN_WINDOW_MINUTES = 700;
  const MINUTE = 60_000;
  const CYCLE_MS = Math.max(settings.refreshMs, 1_000);

  // One step per refresh, so a client sees a new price on every frame.
  const step = Math.floor(nowMs / CYCLE_MS);
  // Volatility is how far each step moves through the price walk; zero means a
  // genuinely still market rather than a slower one.
  const swing = Math.max(0, settings.volatilityBps);
  // Drift biases the direction of travel; the walk itself supplies the shape.
  const trend = Math.round((step * settings.driftBps) / 10);
  const advanced = (step * swing + trend) % OPEN_WINDOW_MINUTES;
  const minutesFromEpoch = ((advanced % OPEN_WINDOW_MINUTES) + OPEN_WINDOW_MINUTES) % OPEN_WINDOW_MINUTES;

  const provider = createMockMarketData({
    clock: () => MOCK_EPOCH_MS + minutesFromEpoch * MINUTE,
  });

  // Symbols with a live venue stream the venue: the shaping above only ever
  // applies to the generated model. A live fetch failure throws, and the route
  // closes the stream rather than emitting a stale or invented frame.
  const isModelled = await modelledSymbols();
  const live = symbols.filter((s) => !isModelled.has(s));
  // Per symbol: one venue failing drops its symbols from this frame, it does
  // not end the stream for everything else.
  const liveBy = new Map((await quoteEach(live)).map((q) => [q.symbol, q]));
  const modelled = await provider.getQuotes(symbols.filter((s) => isModelled.has(s)));
  const modelBy = new Map(modelled.map((q) => [q.symbol, q]));
  const quotes = symbols.flatMap((s) => {
    const q = liveBy.get(s) ?? modelBy.get(s);
    return q ? [q] : [];
  });
  return quotes.map((q) => ({
    symbol: q.symbol,
    // Strings: a BigInt cannot be serialised into an SSE frame.
    bidMinor: q.bid.minor.toString(),
    askMinor: q.ask.minor.toString(),
    scale: q.bid.scale ?? 5,
    spreadPoints: q.spreadPoints,
    at: nowMs,
  }));
}
