/**
 * Market data provider — the interface the app is written against, plus a
 * deterministic simulated implementation.
 *
 * A REAL implementation (a feed handler over FIX/ITCH, a vendor REST+WebSocket
 * bridge, or the MT5 gateway) would differ in these ways and no others as far as
 * callers are concerned:
 *   - `getInstruments()` becomes a cached fetch of the venue's symbol table;
 *     digits / contract size / volume steps are venue truth, not constants here.
 *   - Quotes arrive pushed, not pulled. `getQuote` reads the last tick from a
 *     local book kept warm by the socket; `subscribe` registers on that book
 *     instead of running a timer, and must handle reconnect, resubscribe and
 *     sequence-gap recovery.
 *   - `getCandles` hits the venue's bar endpoint (or aggregates ticks server
 *     side) with paging and rate limits; it cannot synthesise arbitrary history.
 *   - Session state comes from the venue calendar (holidays, half days, symbol
 *     specific breaks), not the simplified UTC clock below.
 *   - `simulated` flips to `false`, which is the flag the UI badges on.
 *   - Credentials for the feed are referenced by `secretRef` and resolved server
 *     side. No secret is ever a field on these types.
 *
 * Determinism: every price here is a pure function of (symbol, seed, minute).
 * There is no accumulated state and no clock read at module scope, so a server
 * render and a client render of the same instant produce byte-identical output.
 */

import { marketDataError } from "./errors";
import { money, toNumber, type Money } from "@/lib/format";

/* ------------------------------------------------------------------ types */

/** Matches the five validated categorical chart slots in the theme. */
export type AssetClass = "fx" | "metals" | "indices" | "crypto" | "energy";

export type Timeframe = "M1" | "M5" | "M15" | "M30" | "H1" | "H4" | "D1" | "W1";

/** Tradeable symbol metadata. Everything sizing- or margin-related comes from here. */
export type Instrument = {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  /** Price precision. One "point" is 10^-digits of `quoteCurrency`. */
  digits: number;
  baseCurrency: string;
  /** Currency the price — and therefore P&L and margin — is expressed in. */
  quoteCurrency: string;
  /** Units of the base asset in one lot. */
  contractSize: number;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  /** Typical spread in points, before the deterministic session widening. */
  typicalSpreadPoints: number;
  /** True when the figures are synthetic. Real feeds set this false. */
  readonly isSimulated: boolean;
};

/** A single top-of-book tick. Prices are exact minor units, never floats. */
export type Quote = {
  symbol: string;
  bid: Money;
  ask: Money;
  mid: Money;
  /** Current spread in points (10^-digits), already widened for session state. */
  spreadPoints: number;
  /** Epoch ms of the tick. Frozen at the session close while the market is shut. */
  time: number;
  /** False when the venue calendar says this symbol is closed — the quote is stale. */
  sessionOpen: boolean;
  readonly isSimulated: boolean;
};

/**
 * One bar. OHLC are integer **points** (10^-digits of the series currency) so no
 * rounding can creep in; use `candlePrice` to turn one into `Money` for display
 * or `Number(bar.close) / 10 ** digits` for a chart series.
 */
export type Candle = {
  /** Bar open time, epoch ms UTC. */
  time: number;
  open: bigint;
  high: bigint;
  low: bigint;
  close: bigint;
  volume: number;
};

/** A bar series plus the scale needed to interpret it. */
export type Candles = {
  symbol: string;
  timeframe: Timeframe;
  digits: number;
  currency: string;
  /** Ascending by time. Bars falling entirely inside a closed session are absent. */
  bars: Candle[];
  /**
   * True when the requested range held more bars than were returned. Without
   * this a caller asking for three months of M1 got exactly MAX_BARS and a
   * series that looked complete, so the chart drew the wrong window and every
   * indicator computed off it was silently wrong.
   */
  truncated: boolean;
  /** Resume point: pass as `from` to continue. Absent when the range is complete. */
  nextFrom?: string;
  readonly isSimulated: boolean;
};

/** Called on every tick for a subscribed symbol. */
export type QuoteHandler = (quote: Quote) => void;

/** Returned by `subscribe`. Idempotent — calling it twice is safe. */
export type Unsubscribe = () => void;

/**
 * Connection state of a live feed. A consumer that cannot tell a live feed from
 * a silently dead one renders stale prices as current, which in a trading UI is
 * the worst failure mode available.
 */
export type FeedStatus = "live" | "reconnecting" | "closed";

/**
 * Handlers for `subscribe`. A real socket implementation must report reconnect,
 * resubscribe and sequence-gap recovery; the previous signature (one callback,
 * one teardown) had nowhere to put any of it.
 */
export type QuoteSubscription = {
  onQuote: QuoteHandler;
  onStatus?: (status: FeedStatus) => void;
  /** Unknown symbols and transport failures arrive here, not as a throw. */
  onError?: (error: Error) => void;
};

export interface MarketDataProvider {
  /** The full tradeable symbol table. */
  getInstruments(): Promise<Instrument[]>;
  /** Top of book for one symbol. Rejects if the symbol is not in the table. */
  getQuote(symbol: string): Promise<Quote>;
  /** Top of book for many symbols, in the order given. Rejects on any unknown symbol. */
  getQuotes(symbols: string[]): Promise<Quote[]>;
  /**
   * Bars in `[from, to)`, ascending. Bars wholly inside a closed session are
   * omitted, which is what draws the weekend gap on a chart.
   */
  getCandles(
    symbol: string,
    timeframe: Timeframe,
    from: Date,
    to: Date,
    opts?: { limit?: number },
  ): Promise<Candles>;
  /**
   * Stream ticks for `symbols` until the returned function is called. The handler
   * fires once per symbol per tick; it never fires after unsubscribe.
   */
  subscribe(symbols: string[], handlers: QuoteSubscription): Unsubscribe;
}

/** Turn a bar's integer points into `Money`. */
export const candlePrice = (series: Pick<Candles, "digits" | "currency">, points: bigint): Money => ({
  minor: points,
  currency: series.currency,
  scale: series.digits,
});

/* ------------------------------------------------- deterministic price model */

/** FNV-1a over the stringified parts, mixed, normalised to [0,1). Engine-stable. */
function hash(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const s = typeof part === "string" ? part : String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h = Math.imul(h ^ (h >>> 13), 0x2545f491);
  }
  return (h >>> 0) / 4294967296;
}

const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** Value noise in [-1,1], continuous in `x`. */
function noise(key: string, seed: number, x: number): number {
  const i = Math.floor(x);
  const a = hash(key, seed, i) * 2 - 1;
  const b = hash(key, seed, i + 1) * 2 - 1;
  return a + (b - a) * smoothstep(x - i);
}

/**
 * Fractional Brownian walk over minutes — several octaves of value noise, so the
 * path has both intraday chop and multi-day trend while staying O(1) to sample
 * at any point in time. Range is roughly [-2, 2].
 */
function walk(symbol: string, seed: number, minutes: number): number {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1 / 1440; // base wavelength: one day
  for (let octave = 0; octave < 5; octave++) {
    sum += noise(symbol, seed + octave * 101, minutes * frequency) * amplitude;
    amplitude *= 0.55;
    frequency *= 2.7;
  }
  return sum;
}

const MINUTE = 60_000;
const WEEK_MINUTES = 7 * 24 * 60;
// Epoch day 0 was a Thursday, so minute-of-week 0 is Thursday 00:00 UTC.
const FRIDAY_CLOSE = 1 * 1440 + 21 * 60;
const SUNDAY_OPEN = 3 * 1440 + 21 * 60;

/**
 * Venue calendar, simplified: crypto never closes; everything else shuts
 * 21:00 Friday → 21:00 Sunday UTC with a one hour rollover break at 21:00 daily.
 * A minute inside a closed window maps back to the last open minute, so the
 * price freezes there and reopens with a gap.
 *
 * ponytail: no holiday calendar and no per-symbol equity/futures hours. Swap in
 * the venue calendar when real sessions matter.
 */
export function clampToOpenMinute(assetClass: AssetClass, minute: number): number {
  if (assetClass === "crypto") return minute;
  const weekMinute = ((minute % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
  if (weekMinute >= FRIDAY_CLOSE && weekMinute < SUNDAY_OPEN) return minute - (weekMinute - FRIDAY_CLOSE);
  const dayMinute = ((minute % 1440) + 1440) % 1440;
  if (dayMinute >= 21 * 60 && dayMinute < 22 * 60) return minute - (dayMinute - 21 * 60);
  return minute;
}

type Spec = Instrument & { basePrice: number; volatility: number; baseVolume: number };

const spec = (
  symbol: string,
  name: string,
  assetClass: AssetClass,
  digits: number,
  baseCurrency: string,
  quoteCurrency: string,
  contractSize: number,
  maxVolume: number,
  typicalSpreadPoints: number,
  basePrice: number,
  volatility: number,
  baseVolume: number,
): Spec => ({
  symbol, name, assetClass, digits, baseCurrency, quoteCurrency, contractSize,
  minVolume: 0.01, maxVolume, volumeStep: 0.01, typicalSpreadPoints,
  isSimulated: true, basePrice, volatility, baseVolume,
});

/** Sixteen symbols across the five asset classes the dashboard already charts. */
const SPECS: Spec[] = [
  spec("EURUSD", "Euro / US Dollar", "fx", 5, "EUR", "USD", 100_000, 100, 8, 1.0843, 0.006, 42_000),
  spec("GBPUSD", "British Pound / US Dollar", "fx", 5, "GBP", "USD", 100_000, 100, 11, 1.2712, 0.007, 28_000),
  spec("USDJPY", "US Dollar / Japanese Yen", "fx", 3, "USD", "JPY", 100_000, 100, 9, 157.20, 0.006, 31_000),
  spec("AUDUSD", "Australian Dollar / US Dollar", "fx", 5, "AUD", "USD", 100_000, 100, 10, 0.6584, 0.008, 18_000),
  spec("USDCAD", "US Dollar / Canadian Dollar", "fx", 5, "USD", "CAD", 100_000, 100, 14, 1.3612, 0.006, 15_000),
  spec("USDCHF", "US Dollar / Swiss Franc", "fx", 5, "USD", "CHF", 100_000, 100, 13, 0.8794, 0.006, 12_000),
  spec("XAUUSD", "Gold / US Dollar", "metals", 2, "XAU", "USD", 100, 50, 22, 2418.50, 0.016, 9_400),
  spec("XAGUSD", "Silver / US Dollar", "metals", 3, "XAG", "USD", 5_000, 50, 25, 29.140, 0.024, 6_100),
  spec("US500", "S&P 500 Index", "indices", 1, "US500", "USD", 1, 200, 4, 5482.5, 0.011, 21_000),
  spec("NAS100", "Nasdaq 100 Index", "indices", 1, "NAS100", "USD", 1, 200, 12, 19_640.0, 0.014, 24_000),
  spec("GER40", "DAX 40 Index", "indices", 1, "GER40", "EUR", 1, 200, 9, 18_420.0, 0.012, 11_000),
  spec("UK100", "FTSE 100 Index", "indices", 1, "UK100", "GBP", 1, 200, 8, 8_210.0, 0.010, 8_300),
  spec("BTCUSD", "Bitcoin / US Dollar", "crypto", 2, "BTC", "USD", 1, 20, 1800, 64_280.00, 0.048, 5_200),
  spec("ETHUSD", "Ethereum / US Dollar", "crypto", 2, "ETH", "USD", 1, 200, 120, 3_412.00, 0.055, 4_400),
  spec("USOIL", "WTI Crude Oil", "energy", 2, "USOIL", "USD", 1_000, 50, 3, 78.42, 0.021, 7_600),
  spec("UKOIL", "Brent Crude Oil", "energy", 2, "UKOIL", "USD", 1_000, 50, 3, 82.16, 0.019, 6_800),
];

/** The public projection of `Spec` — model parameters are not part of the API. */
const INSTRUMENTS: Instrument[] = SPECS.map((s) => ({
  symbol: s.symbol,
  name: s.name,
  assetClass: s.assetClass,
  digits: s.digits,
  baseCurrency: s.baseCurrency,
  quoteCurrency: s.quoteCurrency,
  contractSize: s.contractSize,
  minVolume: s.minVolume,
  maxVolume: s.maxVolume,
  volumeStep: s.volumeStep,
  typicalSpreadPoints: s.typicalSpreadPoints,
  isSimulated: s.isSimulated,
}));

const TIMEFRAME_MINUTES: Record<Timeframe, number> = {
  M1: 1, M5: 5, M15: 15, M30: 30, H1: 60, H4: 240, D1: 1440, W1: 10_080,
};

/** Guard rail: a careless M1 range over five years must not lock the event loop. */
const MAX_BARS = 5_000;

/* --------------------------------------------------------------- the mock */

export type MockMarketDataOptions = {
  /** Same seed ⇒ same prices, forever. Change it to get a different market. */
  seed?: number;
  /** Injected clock, so tests and SSR can pin "now". Never read at module scope. */
  clock?: () => number;
  /** Tick interval for `subscribe`, in ms. */
  tickMs?: number;
};

/** A fixed instant, not `Date.now()`, so server and client renders agree. */
/** Exported so the streaming feed can advance FROM a known-open instant. */
export const MOCK_EPOCH_MS = Date.UTC(2026, 7, 27, 9, 0, 0);

export function createMockMarketData(options: MockMarketDataOptions = {}): MarketDataProvider {
  const seed = options.seed ?? 20260827;
  // A fixed instant, not `Date.now()`, so a server render and a client render
  // agree. Pass an explicit clock to advance time in a test or a ticker.
  const clock = options.clock ?? (() => MOCK_EPOCH_MS);
  const tickMs = options.tickMs ?? 1000;

  const bySymbol = new Map(SPECS.map((s) => [s.symbol, s]));

  const lookup = (symbol: string): Spec => {
    const found = bySymbol.get(symbol);
    if (!found) throw marketDataError("unknown_symbol", `unknown symbol "${symbol}"`);
    return found;
  };

  /** Mid price as a plain number, at a possibly fractional minute. */
  const midAt = (s: Spec, minute: number): number =>
    s.basePrice * Math.exp(s.volatility * walk(s.symbol, seed, clampToOpenMinute(s.assetClass, minute)));

  /**
   * Spread in points: the instrument's typical spread, widened by a deterministic
   * jitter and hard-widened for the first fifteen minutes after a session opens.
   */
  const spreadAt = (s: Spec, minute: number): number => {
    const openMinute = clampToOpenMinute(s.assetClass, minute);
    const jitter = 1 + 0.9 * hash(s.symbol, "spread", seed, Math.floor(openMinute));
    // Wide for the first quarter hour after a break: fifteen minutes ago was shut.
    const reopened = clampToOpenMinute(s.assetClass, openMinute - 15) !== openMinute - 15;
    return Math.max(1, Math.round(s.typicalSpreadPoints * jitter * (reopened ? 3 : 1)));
  };

  const quoteAt = (s: Spec, atMs: number): Quote => {
    const minute = Math.floor(atMs / MINUTE);
    const openMinute = clampToOpenMinute(s.assetClass, minute);
    const sessionOpen = openMinute === minute;
    const scale = 10 ** s.digits;
    const points = spreadAt(s, minute);
    // `minute`, not `atMs / MINUTE`: sampling the walk at a fractional minute
    // makes the mid move with wall-clock milliseconds, so the same instant
    // renders differently on the server and the client. `spreadAt` already
    // quantises; this must match it for a quote to be a pure function of
    // (symbol, seed, minute).
    const midPoints = BigInt(Math.round(midAt(s, minute) * scale));
    const half = BigInt(Math.round(points / 2));
    const mk = (minor: bigint): Money => ({ minor, currency: s.quoteCurrency, scale: s.digits });
    return {
      symbol: s.symbol,
      bid: mk(midPoints - half),
      ask: mk(midPoints + BigInt(points) - half),
      mid: mk(midPoints),
      spreadPoints: points,
      time: sessionOpen ? atMs : openMinute * MINUTE,
      sessionOpen,
      isSimulated: true,
    };
  };

  return {
    async getInstruments() {
      return INSTRUMENTS;
    },

    async getQuote(symbol) {
      return quoteAt(lookup(symbol), clock());
    },

    async getQuotes(symbols) {
      const now = clock();
      return symbols.map((symbol) => quoteAt(lookup(symbol), now));
    },

    async getCandles(symbol, timeframe, from, to, opts) {
      const s = lookup(symbol);
      const cap = Math.max(1, Math.min(opts?.limit ?? MAX_BARS, MAX_BARS));
      const step = TIMEFRAME_MINUTES[timeframe];
      const scale = 10 ** s.digits;
      const first = Math.floor(from.getTime() / MINUTE / step) * step;
      const last = Math.floor((to.getTime() - 1) / MINUTE / step) * step;
      const bars: Candle[] = [];

      // hoisted so truncation can be judged after the loop
      let m = first;
      for (; m <= last && bars.length < cap; m += step) {
        // A bar whose first and last minute both clamp backwards is wholly closed.
        const opens = clampToOpenMinute(s.assetClass, m) === m;
        const closes = clampToOpenMinute(s.assetClass, m + step - 1) === m + step - 1;
        if (!opens && !closes) continue;

        const samples: number[] = [];
        for (let k = 0; k <= 5; k++) samples.push(midAt(s, m + (step * k) / 5));
        const open = samples[0];
        const close = samples[samples.length - 1];
        const body = Math.max(...samples) - Math.min(...samples);
        const wick = (body || open * s.volatility * 0.02) * (0.15 + 0.5 * hash(s.symbol, "wick", seed, m));
        const high = Math.max(...samples) + wick * hash(s.symbol, "hi", seed, m);
        const low = Math.min(...samples) - wick * hash(s.symbol, "lo", seed, m);
        const activity = 0.4 + 1.2 * hash(s.symbol, "vol", seed, m);

        bars.push({
          time: m * MINUTE,
          open: BigInt(Math.round(open * scale)),
          high: BigInt(Math.round(high * scale)),
          low: BigInt(Math.round(low * scale)),
          close: BigInt(Math.round(close * scale)),
          volume: Math.round(((s.baseVolume * step) / 60) * activity),
        });
      }

      // Say so when the range held more than we returned, and hand back a
      // resume point, rather than returning a short series that looks whole.
      const lastBar = bars[bars.length - 1];
      const truncated = m <= last;
      return {
        symbol: s.symbol,
        timeframe,
        digits: s.digits,
        currency: s.quoteCurrency,
        bars,
        truncated,
        nextFrom: truncated && lastBar ? new Date(lastBar.time + step * MINUTE).toISOString() : undefined,
        isSimulated: true,
      };
    },

    subscribe(symbols, handlers) {
      const { onQuote, onStatus, onError } = handlers;
      let specs: Spec[];
      try {
        specs = symbols.map(lookup);
      } catch (error) {
        // Reported, not thrown: every sibling method rejects a promise, and a
        // synchronous throw from a method that otherwise returns a teardown
        // function is a failure mode callers do not expect.
        onError?.(error as Error);
        onStatus?.("closed");
        return () => {};
      }
      let live = true;
      onStatus?.("live");
      const timer = setInterval(() => {
        if (!live) return;
        const now = clock();
        try {
          for (const s of specs) onQuote(quoteAt(s, now));
        } catch (error) {
          onError?.(error as Error);
        }
      }, tickMs);
      return () => {
        if (!live) return;
        live = false;
        clearInterval(timer);
        onStatus?.("closed");
      };
    },
  };
}

/**
 * Default instance. Constructing it reads no clock, so importing this module is
 * still safe at module scope on both server and client.
 */
export const mockMarketDataProvider: MarketDataProvider = createMockMarketData();

/** Convenience for callers that need the mid as a plain number (charts, sizing). */
export const midOf = (quote: Quote): number => toNumber(quote.mid);

/** Build a price `Money` at an instrument's precision, e.g. for a limit order. */
export const priceOf = (instrument: Pick<Instrument, "digits" | "quoteCurrency">, price: number): Money =>
  money(price, instrument.quoteCurrency, instrument.digits);
