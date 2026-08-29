/**
 * ResearchProvider — analyst trade ideas, market news, the economic calendar and
 * an instrument screener. Everything the mock returns carries `isSimulated: true`.
 *
 * A REAL implementation (Trading Central, Acuity, a newswire) differs in ways the
 * interface deliberately leaves room for:
 *  - It calls the vendor over HTTPS **from the server only**, authenticating with a
 *    key resolved from a secret store at call time. The key never reaches a bundle.
 *  - Entitlements are per account tier and per region, and vendor contracts forbid
 *    redistribution — responses are proxied to the signed-in user, never cached in
 *    a public CDN or re-published.
 *  - Pagination becomes cursor-based and responses become cacheable (ETag / TTL);
 *    `limit` here just slices an in-memory array.
 *  - Calendar rows arrive in the vendor's timezone and must be normalised to UTC,
 *    and `actual` lands *after* the release as a revision of an existing event id.
 *    The mock's values are final and never change.
 *  - `isSimulated` becomes `false`, which is the single signal the UI uses to decide
 *    whether to show the demo badge.
 */

import type { Money } from "@/lib/format";

/** Local marker so every returned record states, in its type, that it is fabricated. */
// marker lives in ./simulated.ts so one badge helper covers all seven providers
import type { Simulated as Sim } from "./simulated";
import { paginate, type Page } from "./paging";

export type MarketKind = "fx" | "metals" | "indices" | "crypto" | "energy";
export type IdeaDirection = "long" | "short";
export type IdeaHorizon = "intraday" | "swing" | "position";
/** 1 = speculative, 5 = highest conviction. */
export type Conviction = 1 | 2 | 3 | 4 | 5;
export type Sentiment = "positive" | "negative" | "neutral";
export type EventImpact = "low" | "medium" | "high";

export type TradeIdea = Sim & {
  id: string;
  symbol: string;
  name: string;
  market: MarketKind;
  direction: IdeaDirection;
  horizon: IdeaHorizon;
  conviction: Conviction;
  headline: string;
  rationale: string;
  /**
   * Levels are quoted in the instrument's quote currency and carried as `Money`
   * so an FX rate never degrades into a float. USDJPY 156.42 is
   * `{ minor: 15642n, currency: "JPY", scale: 2 }`.
   */
  entry: Money;
  target: Money;
  stop: Money;
  /** ISO-8601, UTC. */
  publishedAt: string;
  /** Attribution the vendor licence requires the UI to display. */
  source: string;
};

export type IdeaFilter = {
  /** Opaque keyset cursor from a previous page. */
  cursor?: string;
  /** Exact, upper-case instrument symbols. Empty or omitted means "any". */
  symbols?: readonly string[];
  markets?: readonly MarketKind[];
  direction?: IdeaDirection;
  horizon?: IdeaHorizon;
  /** Drops ideas below this conviction. */
  minConviction?: Conviction;
  /** ISO-8601; drops ideas published strictly before it. */
  since?: string;
  limit?: number;
};

export type NewsItem = Sim & {
  id: string;
  headline: string;
  summary: string;
  source: string;
  /**
   * Publisher permalink. `null` in the mock on purpose — inventing a URL would be
   * a fabricated citation. A real implementation returns the vendor's permalink.
   */
  url: string | null;
  symbols: readonly string[];
  markets: readonly MarketKind[];
  sentiment: Sentiment;
  /** ISO-8601, UTC. */
  publishedAt: string;
};

export type NewsFilter = {
  /** Opaque keyset cursor from a previous page. */
  cursor?: string;
  symbols?: readonly string[];
  markets?: readonly MarketKind[];
  sources?: readonly string[];
  sentiment?: Sentiment;
  /** Case-insensitive substring match over headline and summary. */
  query?: string;
  /** ISO-8601 bounds, half-open: `[since, until)`. */
  since?: string;
  until?: string;
  limit?: number;
};

export type CalendarEvent = Sim & {
  id: string;
  /** ISO-8601, UTC. Vendor-local release times are normalised before they get here. */
  at: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** ISO 4217 of the currency the release moves. */
  currency: string;
  title: string;
  impact: EventImpact;
  /**
   * Pre-formatted with its unit ("3.2%", "215K") because releases are not money and
   * not all of them are numbers. `null` until the release lands.
   */
  actual: string | null;
  forecast: string | null;
  previous: string | null;
};

export type ScreenCriteria = {
  markets?: readonly MarketKind[];
  /**
   * Inclusive last-price band. Each bound carries its own currency, and an
   * instrument quoted in a different one is simply out of the band, so a band can
   * be applied to a universe that mixes quote currencies.
   */
  price?: { min?: Money; max?: Money };
  /** Inclusive session-change band, in percent. */
  changePct?: { min?: number; max?: number };
  minVolume?: number;
  sortBy?: "symbol" | "changePct" | "volume";
  sortDir?: "asc" | "desc";
  limit?: number;
};

export type ScreenMatch = Sim & {
  symbol: string;
  name: string;
  market: MarketKind;
  last: Money;
  changePct: number;
  /** Session volume in contracts/units — a count, not money. */
  volume: number;
};

export type ScreenResult = Sim & {
  matches: readonly ScreenMatch[];
  /** Matches before `limit` was applied. */
  total: number;
  truncated: boolean;
};

/**
 * Who is asking. Entitlements are per account tier and per region, so a real
 * implementation cannot scope a response without a subject -- the previous
 * signatures had nowhere to put one.
 */
export type Principal = { userId: string; tier?: string; region?: string };

export interface ResearchProvider {
  /** Analyst trade ideas, newest first. */
  getIdeas(principal: Principal, filter?: IdeaFilter): Promise<Page<TradeIdea>>;
  /** Market news, newest first. */
  getNews(principal: Principal, filter?: NewsFilter): Promise<Page<NewsItem>>;
  /**
   * Economic calendar events in the half-open range `[from, to)`, chronological.
   *
   * `currencies` narrows to the releases that move the currencies a client
   * actually holds. Omitted means every currency — a filter that defaults to
   * empty would hide the calendar from anyone who did not ask.
   */
  getCalendar(
    principal: Principal,
    from: Date,
    to: Date,
    opts?: { limit?: number; cursor?: string; currencies?: readonly string[] },
  ): Promise<Page<CalendarEvent>>;
  /** Instrument screener. Criteria are ANDed. */
  screen(principal: Principal, criteria: ScreenCriteria): Promise<ScreenResult>;
}

// ---------------------------------------------------------------------------
// Mock implementation
// ---------------------------------------------------------------------------

const px = (minor: number, scale: number, currency = "USD"): Money => ({
  minor: BigInt(minor),
  currency,
  scale,
});

const pow10 = (k: number) => BigInt("1" + "0".repeat(k));

/** Compares two same-currency `Money` values across differing scales. */
function cmpMinor(a: Money, b: Money): number {
  const sa = a.scale ?? 2;
  const sb = b.scale ?? 2;
  const s = Math.max(sa, sb);
  const av = a.minor * pow10(s - sa);
  const bv = b.minor * pow10(s - sb);
  return av < bv ? -1 : av > bv ? 1 : 0;
}

/**
 * Inclusive price band. The universe spans several quote currencies, so a bound
 * carries its own: an instrument quoted in a different currency is out of the band
 * rather than an error, which is what lets one screen mix FX, indices and metals.
 */
function inBand(value: Money, min?: Money, max?: Money): boolean {
  if (min && (value.currency !== min.currency || cmpMinor(value, min) < 0)) return false;
  if (max && (value.currency !== max.currency || cmpMinor(value, max) > 0)) return false;
  return true;
}

/** Parses an ISO-8601 filter bound. Malformed input is a caller bug, not an empty filter. */
function bound(iso: string | undefined, label: string): number | undefined {
  if (iso === undefined) return undefined;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new TypeError(`${label} is not a valid ISO-8601 timestamp: ${iso}`);
  return t;
}

/** An omitted or empty allow-list means "any". */
const allows = <T>(list: readonly T[] | undefined, value: T) =>
  !list || list.length === 0 || list.includes(value);

const allowsAny = <T>(list: readonly T[] | undefined, values: readonly T[]) =>
  !list || list.length === 0 || values.some((v) => list.includes(v));

const newestFirst = (a: { publishedAt: string }, b: { publishedAt: string }) =>
  Date.parse(b.publishedAt) - Date.parse(a.publishedAt);

const cap = <T>(rows: readonly T[], limit: number | undefined) =>
  limit === undefined ? rows : rows.slice(0, Math.max(0, limit));

const IDEAS: readonly TradeIdea[] = [
  {
    isSimulated: true, id: "idea-gbpusd-1", symbol: "GBPUSD", name: "Pound / US Dollar",
    market: "fx", direction: "long", horizon: "intraday", conviction: 3,
    headline: "Cable holds the 1.2680 shelf into the London fix",
    rationale: "Third defence of the same intraday shelf with a rising low each time. Invalidated on an hourly close below it.",
    entry: px(12715, 4), target: px(12790, 4), stop: px(12678, 4),
    publishedAt: "2026-08-27T08:10:00Z", source: "Helix Desk Notes",
  },
  {
    isSimulated: true, id: "idea-us500-1", symbol: "US500", name: "US 500 Index",
    market: "indices", direction: "long", horizon: "intraday", conviction: 2,
    headline: "Index grinds along the upper band ahead of the payrolls print",
    rationale: "Breadth is narrow and the move is carried by three sectors, so size it small. Flat before the release either way.",
    entry: px(56124, 1), target: px(56680, 1), stop: px(55810, 1),
    publishedAt: "2026-08-26T13:05:00Z", source: "Helix Desk Notes",
  },
  {
    isSimulated: true, id: "idea-eurusd-1", symbol: "EURUSD", name: "Euro / US Dollar",
    market: "fx", direction: "short", horizon: "swing", conviction: 4,
    headline: "Rate-differential drift argues for a fade of the 1.0900 handle",
    rationale: "Two-year spread has widened for six sessions while spot went sideways. The pair usually closes that gap rather than the spread.",
    entry: px(10842, 4), target: px(10680, 4), stop: px(10925, 4),
    publishedAt: "2026-08-26T07:40:00Z", source: "Northwind Research",
  },
  {
    isSimulated: true, id: "idea-xauusd-1", symbol: "XAUUSD", name: "Gold / US Dollar",
    market: "metals", direction: "long", horizon: "position", conviction: 5,
    headline: "Gold basing above the prior breakout with real yields rolling over",
    rationale: "The pullback stopped exactly where the breakout began and held for four weeks. Adds on weakness, not on strength.",
    entry: px(241860, 2), target: px(256000, 2), stop: px(235200, 2),
    publishedAt: "2026-08-26T06:15:00Z", source: "Northwind Research",
  },
  {
    isSimulated: true, id: "idea-usdjpy-1", symbol: "USDJPY", name: "US Dollar / Japanese Yen",
    market: "fx", direction: "short", horizon: "swing", conviction: 3,
    headline: "Intervention risk caps the upside above 158",
    rationale: "Carry still favours the long side, which is exactly why the crowded book is the risk. Reward is asymmetric below 158.",
    entry: px(15642, 2, "JPY"), target: px(15280, 2, "JPY"), stop: px(15810, 2, "JPY"),
    publishedAt: "2026-08-25T22:05:00Z", source: "Northwind Research",
  },
  {
    isSimulated: true, id: "idea-btcusd-1", symbol: "BTCUSD", name: "Bitcoin / US Dollar",
    market: "crypto", direction: "long", horizon: "swing", conviction: 4,
    headline: "Range compression into the monthly close usually resolves upward",
    rationale: "Realised volatility at a six-month low with open interest flat. Direction is a coin flip; the expansion is not.",
    entry: px(6124000, 2), target: px(6850000, 2), stop: px(5790000, 2),
    publishedAt: "2026-08-25T11:20:00Z", source: "Helix Desk Notes",
  },
  {
    isSimulated: true, id: "idea-ger40-1", symbol: "GER40", name: "Germany 40 Index",
    market: "indices", direction: "short", horizon: "swing", conviction: 2,
    headline: "Index diverges from its own new-highs list",
    rationale: "Price made a higher high, participation did not. A tactical fade, not a reversal call.",
    entry: px(184205, 1, "EUR"), target: px(179500, 1, "EUR"), stop: px(186600, 1, "EUR"),
    publishedAt: "2026-08-25T09:30:00Z", source: "Helix Desk Notes",
  },
  {
    isSimulated: true, id: "idea-usoil-1", symbol: "USOIL", name: "WTI Crude Oil",
    market: "energy", direction: "short", horizon: "swing", conviction: 3,
    headline: "Crude fails at the 200-day for the third time this quarter",
    rationale: "Inventories have built four weeks running while the curve flattened. Cover into 73 rather than holding for the round number.",
    entry: px(7842, 2), target: px(7310, 2), stop: px(8140, 2),
    publishedAt: "2026-08-24T15:45:00Z", source: "Northwind Research",
  },
];

const NEWS: readonly NewsItem[] = [
  {
    isSimulated: true, id: "news-1",
    headline: "Dollar steadies as traders trim positions before the payrolls print",
    summary: "Majors traded in narrow ranges overnight with volumes about a fifth below the twenty-day average.",
    source: "Helix Wire", url: null, symbols: ["EURUSD", "GBPUSD", "USDJPY"], markets: ["fx"],
    sentiment: "neutral", publishedAt: "2026-08-27T06:55:00Z",
  },
  {
    isSimulated: true, id: "news-2",
    headline: "Gold extends its fourth weekly gain on softer real yields",
    summary: "Bullion held above the prior breakout area as the long end of the curve richened for a second session.",
    source: "Helix Wire", url: null, symbols: ["XAUUSD", "XAGUSD"], markets: ["metals"],
    sentiment: "positive", publishedAt: "2026-08-27T05:20:00Z",
  },
  {
    isSimulated: true, id: "news-3",
    headline: "Crude slips as another inventory build lands above expectations",
    summary: "The front spread flattened on the print, and refinery runs stayed below the seasonal norm.",
    source: "Simulated Macro Feed", url: null, symbols: ["USOIL", "UKOIL"], markets: ["energy"],
    sentiment: "negative", publishedAt: "2026-08-26T16:40:00Z",
  },
  {
    isSimulated: true, id: "news-4",
    headline: "Index futures drift higher on thin summer volumes",
    summary: "Breadth stayed narrow, with three sectors carrying most of the advance.",
    source: "Helix Wire", url: null, symbols: ["US500", "US100", "GER40"], markets: ["indices"],
    sentiment: "positive", publishedAt: "2026-08-26T14:12:00Z",
  },
  {
    isSimulated: true, id: "news-5",
    headline: "Bitcoin volatility falls to a six-month low as open interest flattens",
    summary: "Realised volatility compressed for a third week while perpetual funding stayed close to neutral.",
    source: "Northwind Desk Notes", url: null, symbols: ["BTCUSD", "ETHUSD"], markets: ["crypto"],
    sentiment: "neutral", publishedAt: "2026-08-26T09:05:00Z",
  },
  {
    isSimulated: true, id: "news-6",
    headline: "Yen firms after officials repeat their line on disorderly moves",
    summary: "Spot reversed roughly half a percent within the hour before settling into the prior range.",
    source: "Simulated Macro Feed", url: null, symbols: ["USDJPY", "EURJPY"], markets: ["fx"],
    sentiment: "positive", publishedAt: "2026-08-25T23:30:00Z",
  },
  {
    isSimulated: true, id: "news-7",
    headline: "Silver underperforms gold as industrial demand indicators soften",
    summary: "The ratio widened for a fifth session, its longest stretch this year.",
    source: "Helix Wire", url: null, symbols: ["XAGUSD", "XAUUSD"], markets: ["metals"],
    sentiment: "negative", publishedAt: "2026-08-25T13:48:00Z",
  },
  {
    isSimulated: true, id: "news-8",
    headline: "European equities close mixed as earnings season winds down",
    summary: "Defensive sectors led while cyclicals lagged, leaving the headline index close to unchanged.",
    source: "Northwind Desk Notes", url: null, symbols: ["GER40", "UK100"], markets: ["indices"],
    sentiment: "neutral", publishedAt: "2026-08-24T16:05:00Z",
  },
];

/** Past releases carry an `actual`; scheduled ones do not, which is how a real feed behaves. */
const CALENDAR: readonly CalendarEvent[] = [
  {
    isSimulated: true, id: "cal-1", at: "2026-08-25T08:00:00Z", country: "DE", currency: "EUR",
    title: "Ifo Business Climate", impact: "medium", actual: "88.4", forecast: "88.9", previous: "89.1",
  },
  {
    isSimulated: true, id: "cal-2", at: "2026-08-25T14:00:00Z", country: "US", currency: "USD",
    title: "New Home Sales", impact: "low", actual: "648K", forecast: "640K", previous: "631K",
  },
  {
    isSimulated: true, id: "cal-3", at: "2026-08-26T12:30:00Z", country: "US", currency: "USD",
    title: "Durable Goods Orders m/m", impact: "medium", actual: "0.4%", forecast: "0.2%", previous: "-0.1%",
  },
  {
    isSimulated: true, id: "cal-4", at: "2026-08-26T14:30:00Z", country: "US", currency: "USD",
    title: "Crude Oil Inventories", impact: "medium", actual: "3.1M", forecast: "1.2M", previous: "2.4M",
  },
  {
    isSimulated: true, id: "cal-5", at: "2026-08-27T06:00:00Z", country: "GB", currency: "GBP",
    title: "Nationwide House Price Index m/m", impact: "low", actual: "0.2%", forecast: "0.1%", previous: "0.3%",
  },
  {
    isSimulated: true, id: "cal-6", at: "2026-08-27T12:30:00Z", country: "US", currency: "USD",
    title: "Advance GDP q/q", impact: "high", actual: null, forecast: "2.1%", previous: "1.8%",
  },
  {
    isSimulated: true, id: "cal-7", at: "2026-08-28T12:30:00Z", country: "US", currency: "USD",
    title: "Core PCE Price Index m/m", impact: "high", actual: null, forecast: "0.2%", previous: "0.2%",
  },
  {
    isSimulated: true, id: "cal-8", at: "2026-08-31T01:30:00Z", country: "AU", currency: "AUD",
    title: "Retail Sales m/m", impact: "medium", actual: null, forecast: "0.3%", previous: "0.5%",
  },
  {
    isSimulated: true, id: "cal-9", at: "2026-09-03T11:45:00Z", country: "EU", currency: "EUR",
    title: "Main Refinancing Rate", impact: "high", actual: null, forecast: "3.25%", previous: "3.25%",
  },
  {
    isSimulated: true, id: "cal-10", at: "2026-09-04T12:30:00Z", country: "US", currency: "USD",
    title: "Non-Farm Employment Change", impact: "high", actual: null, forecast: "175K", previous: "206K",
  },
];

const UNIVERSE: readonly ScreenMatch[] = [
  { isSimulated: true, symbol: "EURUSD", name: "Euro / US Dollar", market: "fx", last: px(10842, 4), changePct: -0.18, volume: 184_200 },
  { isSimulated: true, symbol: "GBPUSD", name: "Pound / US Dollar", market: "fx", last: px(12715, 4), changePct: 0.24, volume: 96_400 },
  { isSimulated: true, symbol: "USDJPY", name: "US Dollar / Japanese Yen", market: "fx", last: px(15642, 2, "JPY"), changePct: -0.41, volume: 143_800 },
  { isSimulated: true, symbol: "AUDUSD", name: "Australian Dollar / US Dollar", market: "fx", last: px(6612, 4), changePct: 0.09, volume: 61_500 },
  { isSimulated: true, symbol: "XAUUSD", name: "Gold / US Dollar", market: "metals", last: px(241860, 2), changePct: 0.62, volume: 78_900 },
  { isSimulated: true, symbol: "XAGUSD", name: "Silver / US Dollar", market: "metals", last: px(3085, 2), changePct: -0.35, volume: 42_100 },
  { isSimulated: true, symbol: "US500", name: "US 500 Index", market: "indices", last: px(56124, 1), changePct: 0.31, volume: 210_600 },
  { isSimulated: true, symbol: "US100", name: "US Tech 100 Index", market: "indices", last: px(198340, 1), changePct: 0.57, volume: 176_300 },
  { isSimulated: true, symbol: "GER40", name: "Germany 40 Index", market: "indices", last: px(184205, 1, "EUR"), changePct: -0.12, volume: 58_700 },
  { isSimulated: true, symbol: "BTCUSD", name: "Bitcoin / US Dollar", market: "crypto", last: px(6124000, 2), changePct: 1.84, volume: 33_400 },
  { isSimulated: true, symbol: "ETHUSD", name: "Ethereum / US Dollar", market: "crypto", last: px(338250, 2), changePct: 2.16, volume: 51_900 },
  { isSimulated: true, symbol: "USOIL", name: "WTI Crude Oil", market: "energy", last: px(7842, 2), changePct: -1.07, volume: 88_200 },
];

/**
 * Fixture-backed provider. Pure and deterministic — no clock, no PRNG — so a server
 * render and a client render of the same call produce byte-identical output.
 */
/**
 * `cap()` sliced and returned a bare array with nothing saying more rows existed,
 * so a newswire -- the canonical unbounded list -- could not be walked. screen()
 * in this same file already returned total/truncated; this applies it everywhere.
 */
function page<T>(
  rows: readonly T[],
  limit: number | undefined,
  cursor: string | undefined,
  at: (row: T) => string,
  id: (row: T) => string,
): Page<T> {
  const keyed = rows.map((row) => ({ row, at: at(row), id: id(row) }));
  const result = paginate(keyed, limit ?? 25, cursor);
  return {
    items: result.items.map((k) => k.row),
    total: result.total,
    hasMore: result.hasMore,
    nextCursor: result.nextCursor,
  };
}

export const mockResearchProvider: ResearchProvider = {
  async getIdeas(_principal, filter = {}) {
    const since = bound(filter.since, "IdeaFilter.since");
    const rows = IDEAS.filter(
      (i) =>
        allows(filter.symbols, i.symbol) &&
        allows(filter.markets, i.market) &&
        (filter.direction === undefined || i.direction === filter.direction) &&
        (filter.horizon === undefined || i.horizon === filter.horizon) &&
        (filter.minConviction === undefined || i.conviction >= filter.minConviction) &&
        (since === undefined || Date.parse(i.publishedAt) >= since),
    ).sort(newestFirst);
    return page(rows, filter.limit, filter.cursor, (i) => i.publishedAt, (i) => i.id);
  },

  async getNews(_principal, filter = {}) {
    const since = bound(filter.since, "NewsFilter.since");
    const until = bound(filter.until, "NewsFilter.until");
    const q = filter.query?.trim().toLowerCase();
    const rows = NEWS.filter((n) => {
      const at = Date.parse(n.publishedAt);
      return (
        allowsAny(filter.symbols, n.symbols) &&
        allowsAny(filter.markets, n.markets) &&
        allows(filter.sources, n.source) &&
        (filter.sentiment === undefined || n.sentiment === filter.sentiment) &&
        (since === undefined || at >= since) &&
        (until === undefined || at < until) &&
        (!q || `${n.headline} ${n.summary}`.toLowerCase().includes(q))
      );
    }).sort(newestFirst);
    return page(rows, filter.limit, filter.cursor, (n) => n.publishedAt, (n) => n.id);
  },

  async getCalendar(_principal, from, to, opts) {
    const f = from.getTime();
    const t = to.getTime();
    if (Number.isNaN(f) || Number.isNaN(t)) throw new TypeError("getCalendar: from/to must be valid Dates");
    // Uppercased so a caller passing "usd" is not silently given nothing. An
    // empty array is treated as "no filter" rather than "match nothing": the
    // latter turns a client with no positions into a client with no calendar.
    const wanted = opts?.currencies?.length
      ? new Set(opts.currencies.map((c) => c.toUpperCase()))
      : null;

    const rows = CALENDAR.filter((e) => {
      const at = Date.parse(e.at);
      if (at < f || at >= t) return false;
      return wanted ? wanted.has(e.currency.toUpperCase()) : true;
    }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    // A year-wide range against a real vendor is thousands of rows; the previous
    // signature had no limit at all.
    return page(rows, opts?.limit ?? 100, opts?.cursor, (e) => e.at, (e) => e.id);
  },

  async screen(_principal, criteria) {
    const matches = UNIVERSE.filter(
      (m) =>
        allows(criteria.markets, m.market) &&
        inBand(m.last, criteria.price?.min, criteria.price?.max) &&
        (criteria.changePct?.min === undefined || m.changePct >= criteria.changePct.min) &&
        (criteria.changePct?.max === undefined || m.changePct <= criteria.changePct.max) &&
        (criteria.minVolume === undefined || m.volume >= criteria.minVolume),
    );

    const dir = criteria.sortDir === "desc" ? -1 : 1;
    const key = criteria.sortBy ?? "symbol";
    matches.sort((a, b) =>
      key === "symbol" ? a.symbol.localeCompare(b.symbol) * dir : (a[key] - b[key]) * dir,
    );

    const capped = cap(matches, criteria.limit);
    return {
      isSimulated: true,
      matches: capped,
      total: matches.length,
      truncated: capped.length < matches.length,
    };
  },
};
