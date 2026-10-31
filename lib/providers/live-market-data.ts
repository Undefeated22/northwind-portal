import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ProviderError, marketDataError, type MarketDataErrorCode } from "./errors";
import {
  clampToOpenMinute,
  mockMarketDataProvider,
  type Candle,
  type Candles,
  type Instrument,
  type MarketDataProvider,
  type Quote,
  type QuoteSubscription,
  type Timeframe,
} from "./market-data";
import type { Money } from "@/lib/format";
import { cryptoTerms, isTradableListing, type CryptoTerms, type VenueListing } from "@/lib/market/crypto-spec";

/**
 * Live market data, behind the same interface the app already uses.
 *
 * Each symbol is either LIVE — priced from a real venue — or falls back to the
 * generated model until a source is configured for it. The split is per symbol
 * and visible in the data: a live quote carries `isSimulated: false`.
 *
 * Venues (public market-data APIs, no key):
 *   - Coinbase Exchange — BTC-USD, ETH-USD, from the top of book.
 *   - Coinbase's public product list — every other USD-quoted coin the venue
 *     trades, priced from its last trade. ONE request prices all of them, which
 *     is what makes a catalogue of hundreds of coins fit inside the venue's
 *     rate limits. Their terms come from lib/market/crypto-spec.ts, the same
 *     module the instrument sync uses.
 *   - Kraken — EUR/USD and GBP/USD fiat pairs, and PAX Gold (PAXG) for XAUUSD.
 *     PAXG is a token redeemable for one troy ounce of London Good Delivery gold;
 *     it is the gold price, not the interbank spot quote, and /markets says so.
 *
 * Pricing model: the venue supplies the MID. The platform's own spread
 * (`typicalSpreadPoints`, the figure /pricing and /markets publish) is applied
 * around it, as a CFD broker quotes. Showing the venue's raw spread instead
 * would make every stated cost on the site untrue.
 *
 * Sessions: Kraken trades its fiat and gold pairs around the clock, but FX and
 * metals do not. Outside the instrument's session (the calendar in
 * market-data.ts) a quote is frozen at the session's last price and marked
 * closed, and chart bars wholly inside a closed window are dropped.
 *
 * Failure: a quote older than STALE_MS is never served as current. Past that the
 * call throws `feed_unavailable`, and the UI shows a failure — the alternative,
 * quietly substituting a generated price, is the one thing this must not do.
 */

type Source =
  | { venue: "coinbase"; product: string }
  | { venue: "coinbase-bulk"; product: string }
  | { venue: "kraken"; pair: string };

/** Symbols priced from a real venue. Add a row here when a source exists. */
const LIVE_SOURCES: Record<string, Source> = {
  BTCUSD: { venue: "coinbase", product: "BTC-USD" },
  ETHUSD: { venue: "coinbase", product: "ETH-USD" },
  EURUSD: { venue: "kraken", pair: "EURUSD" },
  GBPUSD: { venue: "kraken", pair: "GBPUSD" },
  XAUUSD: { venue: "kraken", pair: "PAXGUSD" },
};

const COINBASE = "https://api.exchange.coinbase.com";
const COINBASE_PRODUCTS = "https://api.coinbase.com/api/v3/brokerage/market/products?product_type=SPOT";
const KRAKEN = "https://api.kraken.com/0/public";
const QUOTE_TTL_MS = 2_000;
/** A session-close price does not change until the session reopens. */
const CLOSED_TTL_MS = 10 * 60_000;
const CANDLE_TTL_MS = 30_000;
const STALE_MS = 60_000;
const TIMEOUT_MS = 4_000;
const MINUTE = 60_000;

const TF_MINUTES: Record<Timeframe, number> = { M1: 1, M5: 5, M15: 15, M30: 30, H1: 60, H4: 240, D1: 1440, W1: 10080 };

/** Coinbase serves these granularities natively; the rest are aggregated. */
const CB_NATIVE: Partial<Record<Timeframe, number>> = { M1: 60, M5: 300, M15: 900, H1: 3600, D1: 86400 };
const CB_AGGREGATE: Partial<Record<Timeframe, Timeframe>> = { M30: "M15", H4: "H1", W1: "D1" };
/** Coinbase returns at most 300 candles per request. */
const CB_PAGE = 300;
/** Kraken serves every app timeframe natively, as its most recent 720 bars. */
const KRAKEN_BARS = 720;

const unavailable = (message: string) =>
  new ProviderError<MarketDataErrorCode>("market-data", "feed_unavailable", message, { retryable: true });

/**
 * A venue decimal string to integer points at `digits`, with no float in
 * between. "77299.805" at 2 digits is 7729980 (truncated); rounding happens on
 * the mid, where the platform spread is applied anyway.
 */
export function decimalToPoints(value: string, digits: number): bigint {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) throw unavailable(`unparseable price "${value}"`);
  const [, sign, whole, frac = ""] = m;
  const points = BigInt(whole + frac.padEnd(digits, "0").slice(0, digits));
  return sign ? -points : points;
}

async function getJson<T>(url: string): Promise<T> {
  let res: Response | undefined;
  // One retry on a dropped connection — a reset mid-handshake is common and
  // transient. An HTTP error status is an answer, and is not retried.
  for (let attempt = 0; !res; attempt++) {
    try {
      res = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Accept: "application/json", "User-Agent": "northwind-portal" },
      });
    } catch (e) {
      // Next signals "render this dynamically" by throwing from fetch during a
      // prerender. That is control flow, not a venue failure — let it through.
      unstable_rethrow(e);
      if (attempt >= 1) throw unavailable(`venue did not answer: ${(e as Error).message}`);
    }
  }
  if (!res.ok) throw unavailable(`venue answered ${res.status}`);
  return res.json() as Promise<T>;
}

/* ---------------------------------------------------------- crypto universe */

export type UniverseEntry = { terms: CryptoTerms; price: string; changePct: number; quoteVolume: number };

let universeCache: { at: number; map: Map<string, UniverseEntry> } | undefined;
let universePending: Promise<Map<string, UniverseEntry>> | undefined;

/**
 * Every tradable USD-quoted coin on the venue, with its current price — one
 * request, cached for QUOTE_TTL_MS and shared by every caller in the process.
 * A failed refresh serves the previous list for up to STALE_MS, then throws.
 */
export async function cryptoUniverse(): Promise<Map<string, UniverseEntry>> {
  if (universeCache && Date.now() - universeCache.at < QUOTE_TTL_MS) return universeCache.map;
  universePending ??= getJson<{ products: VenueListing[] }>(COINBASE_PRODUCTS)
    .then((r) => {
      const map = new Map<string, UniverseEntry>();
      for (const l of r.products ?? []) {
        if (!isTradableListing(l)) continue;
        const terms = cryptoTerms(l);
        map.set(terms.symbol, {
          terms,
          price: l.price,
          changePct: Number(l.price_percentage_change_24h) || 0,
          quoteVolume: Number(l.approximate_quote_24h_volume) || 0,
        });
      }
      if (!map.size) throw unavailable("venue returned no tradable products");
      universeCache = { at: Date.now(), map };
      return map;
    })
    .catch((e) => {
      unstable_rethrow(e);
      if (universeCache && Date.now() - universeCache.at < STALE_MS) return universeCache.map;
      throw e;
    })
    .finally(() => { universePending = undefined; });
  return universePending;
}

const universeInstrument = (t: CryptoTerms): Instrument => ({
  symbol: t.symbol,
  name: t.name,
  assetClass: "crypto",
  digits: t.digits,
  baseCurrency: t.base,
  quoteCurrency: "USD",
  contractSize: t.contractSize,
  minVolume: 0.01,
  maxVolume: 100,
  volumeStep: 0.01,
  typicalSpreadPoints: t.spreadPoints,
  isSimulated: false,
});

/* ------------------------------------------------------------- venue reads */

type Book = { bid: string; ask: string; time: number };
/** Bars in the venue's own decimal strings, ascending. */
type RawBar = { time: number; open: string; high: string; low: string; close: string; volume: number };

type CoinbaseTicker = { bid: string; ask: string; time: string };
/** [time (s), low, high, open, close, volume], newest first. */
type CoinbaseCandle = [number, number, number, number, number, number];

async function coinbaseBook(product: string): Promise<Book> {
  const t = await getJson<CoinbaseTicker>(`${COINBASE}/products/${product}/ticker`);
  const time = Date.parse(t.time);
  return { bid: t.bid, ask: t.ask, time: Number.isFinite(time) ? time : Date.now() };
}

async function coinbaseBars(product: string, tf: Timeframe, from: number, to: number): Promise<RawBar[]> {
  const native = CB_NATIVE[tf];
  if (!native) {
    const via = CB_AGGREGATE[tf];
    if (!via) throw marketDataError("unsupported_timeframe", `timeframe ${tf} is not supported`);
    return aggregate(await coinbaseBars(product, via, from, to), tf);
  }
  const out: RawBar[] = [];
  for (let start = from; start < to; start += native * 1000 * CB_PAGE) {
    const end = Math.min(to, start + native * 1000 * CB_PAGE);
    const rows = await getJson<CoinbaseCandle[]>(
      `${COINBASE}/products/${product}/candles?granularity=${native}` +
        `&start=${new Date(start).toISOString()}&end=${new Date(end).toISOString()}`,
    );
    // Candle values arrive as JSON numbers; fixed-point text keeps the later
    // conversion to points exact at the instrument's scale.
    for (const [t, low, high, open, close, volume] of rows) {
      out.push({ time: t * 1000, open: open.toFixed(8), high: high.toFixed(8), low: low.toFixed(8), close: close.toFixed(8), volume });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

type KrakenResult<T> = { error: string[]; result: Record<string, T> };
type KrakenTicker = { a: [string, string, string]; b: [string, string, string] };
/** [time (s), open, high, low, close, vwap, volume, count] */
type KrakenOhlc = [number, string, string, string, string, string, string, number];

/** Kraken keys results by its own pair name (ZEURZUSD); there is one per call. */
function krakenFirst<T>(r: KrakenResult<T>, what: string): T {
  if (r.error?.length) throw unavailable(`Kraken ${what}: ${r.error.join(", ")}`);
  const key = Object.keys(r.result ?? {}).find((k) => k !== "last");
  if (!key) throw unavailable(`Kraken ${what}: empty result`);
  return r.result[key];
}

async function krakenBook(pair: string): Promise<Book> {
  const t = krakenFirst(await getJson<KrakenResult<KrakenTicker>>(`${KRAKEN}/Ticker?pair=${pair}`), "ticker");
  return { bid: t.b[0], ask: t.a[0], time: Date.now() };
}

async function krakenBars(pair: string, tf: Timeframe): Promise<RawBar[]> {
  const rows = krakenFirst(
    await getJson<KrakenResult<KrakenOhlc[]>>(`${KRAKEN}/OHLC?pair=${pair}&interval=${TF_MINUTES[tf]}`),
    "OHLC",
  );
  return rows.map(([t, open, high, low, close, , volume]) => ({
    time: t * 1000, open, high, low, close, volume: Number(volume),
  }));
}

function aggregate(bars: RawBar[], tf: Timeframe): RawBar[] {
  const span = TF_MINUTES[tf] * MINUTE;
  const groups = new Map<number, RawBar[]>();
  for (const b of bars) {
    const key = Math.floor(b.time / span) * span;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(b);
  }
  const max = (xs: string[]) => xs.reduce((m, x) => (Number(x) > Number(m) ? x : m));
  const min = (xs: string[]) => xs.reduce((m, x) => (Number(x) < Number(m) ? x : m));
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([time, g]) => ({
      time,
      open: g[0].open,
      close: g[g.length - 1].close,
      high: max(g.map((b) => b.high)),
      low: min(g.map((b) => b.low)),
      volume: g.reduce((s, b) => s + b.volume, 0),
    }));
}

async function bulkBook(symbol: string): Promise<Book> {
  const hit = (await cryptoUniverse()).get(symbol);
  if (!hit) throw unavailable(`${symbol} is no longer listed by the venue`);
  // The product list carries the last trade, not a book: it is the mid, and
  // the platform spread goes around it like every other symbol.
  return { bid: hit.price, ask: hit.price, time: Date.now() };
}

const book = (src: Source, symbol: string) =>
  src.venue === "coinbase" ? coinbaseBook(src.product)
  : src.venue === "coinbase-bulk" ? bulkBook(symbol)
  : krakenBook(src.pair);
const bars = (src: Source, tf: Timeframe, from: number, to: number) =>
  src.venue === "kraken" ? krakenBars(src.pair, tf) : coinbaseBars(src.product, tf, from, to);

/* ---------------------------------------------------------------- provider */

export function createLiveMarketData(fallback: MarketDataProvider = mockMarketDataProvider): MarketDataProvider {
  let table: Promise<Map<string, Instrument>> | undefined;
  const instruments = () =>
    (table ??= fallback.getInstruments().then((list) => new Map(list.map((i) => [i.symbol, i]))));

  /** The static table first; any other symbol must be a listed coin. */
  const lookup = async (symbol: string): Promise<Instrument> => {
    const found = (await instruments()).get(symbol);
    if (found) return found;
    const coin = (await cryptoUniverse()).get(symbol);
    if (coin) return universeInstrument(coin.terms);
    throw marketDataError("unknown_symbol", `unknown symbol "${symbol}"`);
  };

  const sourceFor = async (symbol: string): Promise<Source | undefined> => {
    if (LIVE_SOURCES[symbol]) return LIVE_SOURCES[symbol];
    if ((await instruments()).has(symbol)) return undefined; // modelled
    const coin = (await cryptoUniverse()).get(symbol);
    return coin ? { venue: "coinbase-bulk", product: coin.terms.product } : undefined;
  };

  /** Last good quote per symbol, when it was fetched, and any request in flight. */
  const quoteCache = new Map<string, { quote?: Quote; at: number; pending?: Promise<Quote> }>();
  const candleCache = new Map<string, { value: Candles; at: number }>();

  const quoteFromMid = (ins: Instrument, mid: bigint, time: number, sessionOpen: boolean): Quote => {
    const spread = BigInt(ins.typicalSpreadPoints);
    const half = spread / 2n;
    const mk = (minor: bigint): Money => ({ minor, currency: ins.quoteCurrency, scale: ins.digits });
    return {
      symbol: ins.symbol,
      bid: mk(mid - half),
      ask: mk(mid - half + spread),
      mid: mk(mid),
      spreadPoints: ins.typicalSpreadPoints,
      time,
      sessionOpen,
      isSimulated: false,
    };
  };

  async function fetchQuote(ins: Instrument, src: Source): Promise<Quote> {
    const nowMinute = Math.floor(Date.now() / MINUTE);
    const openMinute = clampToOpenMinute(ins.assetClass, nowMinute);

    if (openMinute !== nowMinute) {
      // Session closed: freeze at the session close. The calendar maps every
      // closed minute back to the closing minute itself, so the last bar that
      // ENDS at that minute carries the closing price; anything later is the
      // venue trading on after the market shut.
      const recent = await bars(src, "M5", (openMinute - 60) * MINUTE, (openMinute + 1) * MINUTE);
      const last = recent.filter((b) => b.time + 5 * MINUTE <= openMinute * MINUTE).at(-1);
      if (!last) throw unavailable(`no closing price for ${ins.symbol}`);
      const mid = decimalToPoints(last.close, ins.digits);
      return quoteFromMid(ins, mid, (openMinute + 1) * MINUTE, false);
    }

    const b = await book(src, ins.symbol);
    const bid = decimalToPoints(b.bid, ins.digits);
    const ask = decimalToPoints(b.ask, ins.digits);
    if (bid <= 0n || ask < bid) throw unavailable(`venue sent a crossed or empty book for ${ins.symbol}`);
    return quoteFromMid(ins, (bid + ask) / 2n, b.time, true);
  }

  const ttlFor = (q?: Quote) => (q && !q.sessionOpen ? CLOSED_TTL_MS : QUOTE_TTL_MS);

  async function liveQuote(ins: Instrument, src: Source): Promise<Quote> {
    const hit = quoteCache.get(ins.symbol);
    if (hit?.quote && Date.now() - hit.at < ttlFor(hit.quote)) return hit.quote;
    // Coalesce concurrent callers onto one request.
    if (hit?.pending) return hit.pending;

    const pending = fetchQuote(ins, src)
      .then((quote) => {
        quoteCache.set(ins.symbol, { quote, at: Date.now() });
        return quote;
      })
      .catch((e) => {
        unstable_rethrow(e);
        const last = quoteCache.get(ins.symbol);
        quoteCache.set(ins.symbol, { quote: last?.quote, at: last?.at ?? 0 });
        // A recent quote may cover a blip; an old one is never passed off as current.
        if (last?.quote && Date.now() - last.at < STALE_MS) return last.quote;
        throw e;
      });
    quoteCache.set(ins.symbol, { quote: hit?.quote, at: hit?.at ?? 0, pending });
    return pending;
  }

  async function liveCandles(
    ins: Instrument, src: Source, tf: Timeframe, from: Date, to: Date, limit?: number,
  ): Promise<Candles> {
    const key = `${ins.symbol}|${tf}|${Math.floor(from.getTime() / MINUTE)}|${Math.floor(to.getTime() / MINUTE)}|${limit ?? ""}`;
    const hit = candleCache.get(key);
    if (hit && Date.now() - hit.at < CANDLE_TTL_MS) return hit.value;

    const step = TF_MINUTES[tf];
    if (!step) throw marketDataError("unsupported_timeframe", `timeframe ${tf} is not supported`);
    const raw = await bars(src, tf, from.getTime(), to.getTime());

    const converted: Candle[] = [];
    for (const b of raw) {
      if (b.time < from.getTime() || b.time >= to.getTime()) continue;
      // Keep a bar only if the session is open when it STARTS and stays open
      // past that minute. The calendar counts the closing minute itself as open,
      // so a bar starting exactly at the close would otherwise carry the
      // venue's after-hours trading as if it were market activity.
      const m = Math.floor(b.time / MINUTE);
      const open = (x: number) => clampToOpenMinute(ins.assetClass, x) === x;
      if (!open(m) || !open(m + 1)) continue;
      const p = (v: string) => decimalToPoints(v, ins.digits);
      converted.push({ time: b.time, open: p(b.open), high: p(b.high), low: p(b.low), close: p(b.close), volume: Math.round(b.volume) });
    }

    const cap = limit ?? converted.length;
    const truncated = converted.length > cap;
    // Keep the most RECENT bars when capped — a chart ends at now.
    const kept = truncated ? converted.slice(converted.length - cap) : converted;
    // A venue that keeps only its recent history cannot cover an old window;
    // say so rather than returning a short series that looks complete.
    const short = src.venue === "kraken" && to.getTime() - from.getTime() > KRAKEN_BARS * step * MINUTE;
    const value: Candles = {
      symbol: ins.symbol,
      timeframe: tf,
      digits: ins.digits,
      currency: ins.quoteCurrency,
      bars: kept,
      truncated: truncated || short,
      isSimulated: false,
    };
    candleCache.set(key, { value, at: Date.now() });
    return value;
  }

  const provider: MarketDataProvider = {
    async getInstruments() {
      const table = await instruments();
      const list = [...table.values()].map((i) => (LIVE_SOURCES[i.symbol] ? { ...i, isSimulated: false } : i));
      for (const coin of (await cryptoUniverse()).values()) {
        if (!table.has(coin.terms.symbol)) list.push(universeInstrument(coin.terms));
      }
      return list;
    },

    async getQuote(symbol) {
      const ins = await lookup(symbol);
      const src = await sourceFor(symbol);
      return src ? liveQuote(ins, src) : fallback.getQuote(symbol);
    },

    async getQuotes(symbols) {
      return Promise.all(symbols.map((s) => provider.getQuote(s)));
    },

    async getCandles(symbol, timeframe, from, to, opts) {
      const ins = await lookup(symbol);
      const src = await sourceFor(symbol);
      return src
        ? liveCandles(ins, src, timeframe, from, to, opts?.limit)
        : fallback.getCandles(symbol, timeframe, from, to, opts);
    },

    subscribe(symbols, handlers: QuoteSubscription) {
      let stopped = false;
      handlers.onStatus?.("live");
      const tick = async () => {
        if (stopped) return;
        try {
          for (const q of await provider.getQuotes(symbols)) if (!stopped) handlers.onQuote(q);
        } catch (e) {
          handlers.onStatus?.("reconnecting");
          handlers.onError?.(e as Error);
        }
      };
      void tick();
      const timer = setInterval(tick, QUOTE_TTL_MS);
      return () => {
        stopped = true;
        clearInterval(timer);
      };
    },
  };
  return provider;
}

/**
 * Quote each symbol independently and return the ones that answered, in order.
 *
 * `getQuotes` is all-or-nothing by contract, which is right for an order (one
 * price, one decision) and wrong for a screen of hundreds: one venue blip would
 * blank the trader and the stream for every instrument. A symbol that fails is
 * LEFT OUT — never shown with a stale or invented price — and returns when its
 * venue does.
 */
export async function quoteEach(symbols: string[]): Promise<Quote[]> {
  const settled = await Promise.allSettled(symbols.map((s) => marketData.getQuote(s)));
  const out: Quote[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") out.push(r.value);
    else unstable_rethrow(r.reason);
  }
  return out;
}

/**
 * The subset of `symbols` that can be quoted right now, in the order given.
 *
 * A coin the venue has delisted can still be an active row until the next
 * catalogue sync, and `getQuotes` rejects the WHOLE batch on one unknown
 * symbol — so a screen quoting the catalogue must drop it first, or one
 * delisting takes down the trader for everyone.
 */
export async function quotableSymbols(symbols: string[]): Promise<string[]> {
  const known = new Set((await mockMarketDataProvider.getInstruments()).map((i) => i.symbol));
  const coins = await cryptoUniverse();
  return symbols.filter((s) => known.has(s) || coins.has(s));
}

/**
 * The symbols still priced by the generated model: the static table minus those
 * with a venue. Everything else the app quotes is live.
 */
export async function modelledSymbols(): Promise<Set<string>> {
  const all = await mockMarketDataProvider.getInstruments();
  return new Set(all.map((i) => i.symbol).filter((s) => !LIVE_SOURCES[s]));
}

/** The provider the app runs on. Checks import the mock directly and stay deterministic. */
export const marketData: MarketDataProvider = createLiveMarketData();
