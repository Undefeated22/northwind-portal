/**
 * How a venue crypto listing becomes a tradable instrument.
 *
 * Pure and dependency-free, so the live provider (server-only) and the
 * instrument sync script (plain tsx) derive the SAME terms from the same
 * listing — a provider and a database that disagree about a scale is the
 * ten-fold mispricing the order path refuses.
 */

/** A Coinbase public product, as much of it as the platform uses. */
export type VenueListing = {
  product_id: string;
  base_currency_id: string;
  quote_currency_id: string;
  base_name: string;
  price: string;
  price_increment: string;
  price_percentage_change_24h: string;
  approximate_quote_24h_volume?: string;
  status: string;
  trading_disabled: boolean;
  is_disabled: boolean;
  cancel_only: boolean;
  view_only: boolean;
};

export type CryptoTerms = {
  symbol: string;
  product: string;
  base: string;
  name: string;
  /** Price decimals — the venue's own tick. */
  digits: number;
  /** Coins per lot: a power of ten that puts one lot near $1,000–$10,000. */
  contractSize: number;
  /** The platform spread, published on /markets: 0.20% of price, at least one tick. */
  spreadPoints: number;
};

/**
 * Pegged to a fiat currency, so a USD price for them is a constant, not a market.
 * The venue flags some; the rest are listed here.
 */
export const STABLECOINS = new Set([
  "USDT", "USDC", "DAI", "PYUSD", "GUSD", "EURC", "USD1", "USDS", "PAX", "USDP", "TUSD", "FDUSD", "RLUSD",
  "USDE", "LUSD", "GYEN",
]);

/** The platform spread on crypto, in basis points of price. */
export const CRYPTO_SPREAD_BPS = 20;

export const isTradableListing = (l: VenueListing) =>
  l.quote_currency_id === "USD" &&
  l.status === "online" &&
  !l.trading_disabled && !l.is_disabled && !l.cancel_only && !l.view_only &&
  !STABLECOINS.has(l.base_currency_id) &&
  /^[A-Z0-9]{1,12}$/.test(l.base_currency_id) &&
  Number(l.price) > 0;

/** Decimal places in a tick such as "0.00001000" → 5. */
export function tickDigits(increment: string): number {
  const frac = increment.split(".")[1] ?? "";
  return frac.replace(/0+$/, "").length;
}

/**
 * Coins per lot. Sizing only — never money — so a float is fine here: it picks
 * the power of ten, and the result is an exact integer.
 */
export function lotSize(price: number): number {
  if (!(price > 0)) return 1;
  return 10 ** Math.max(0, Math.ceil(Math.log10(1000 / price)));
}

export function cryptoTerms(l: VenueListing): CryptoTerms {
  const digits = tickDigits(l.price_increment);
  const price = Number(l.price);
  return {
    symbol: `${l.base_currency_id}USD`,
    product: l.product_id,
    base: l.base_currency_id,
    name: `${l.base_name} / US Dollar`,
    digits,
    contractSize: lotSize(price),
    spreadPoints: Math.max(1, Math.round(price * (CRYPTO_SPREAD_BPS / 10_000) * 10 ** digits)),
  };
}
