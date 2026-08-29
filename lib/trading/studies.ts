/**
 * Chart overlays, as arithmetic.
 *
 * Pure and dependency-free so checks/studies.mts can exercise them without a
 * database or a browser — the split lib/trading/margin.ts uses, and the reason
 * checks/order.mts bites.
 *
 * Prices arrive as integers in the instrument's own priceScale and stay that
 * way: an average of five-decimal FX prices routed through a float drifts, and
 * a moving average that disagrees with the candles under it is worse than none.
 */

/** Simple moving average. Index i holds the average of the `period` bars ending at i. */
export function sma(closes: bigint[], period: number): (bigint | null)[] {
  if (period <= 0) throw new Error("sma: period must be positive");
  const out: (bigint | null)[] = [];
  let window = 0n;
  for (let i = 0; i < closes.length; i++) {
    window += closes[i];
    if (i >= period) window -= closes[i - period];
    // Null until there are enough bars. Averaging a short window and drawing it
    // anyway makes the first points a different indicator from the rest.
    out.push(i >= period - 1 ? window / BigInt(period) : null);
  }
  return out;
}

/**
 * Exponential moving average, seeded with the SMA of the first `period` bars.
 *
 * Integer arithmetic throughout: the smoothing factor 2/(period+1) is applied as
 * a numerator and denominator rather than a float, so the series is reproducible
 * and never drifts by a fraction of a tick.
 */
export function ema(closes: bigint[], period: number): (bigint | null)[] {
  if (period <= 0) throw new Error("ema: period must be positive");
  const out: (bigint | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period) return out;

  let prev = closes.slice(0, period).reduce((a, b) => a + b, 0n) / BigInt(period);
  out[period - 1] = prev;

  const num = 2n, den = BigInt(period + 1);
  for (let i = period; i < closes.length; i++) {
    // prev + (close - prev) * 2/(period+1), evaluated before dividing so the
    // multiplication does not lose the remainder.
    prev = prev + ((closes[i] - prev) * num) / den;
    out[i] = prev;
  }
  return out;
}

/** A price the client typed, in major units, to the instrument's own scale. */
export function parseLevel(text: string, priceScale: number): bigint | null {
  const t = text.trim();
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const [whole, frac = ""] = t.split(".");
  if (frac.length > priceScale) return null;
  return BigInt(whole || "0") * 10n ** BigInt(priceScale) + BigInt(frac.padEnd(priceScale, "0") || "0");
}

/** Where a price sits in a chart's vertical span, 0 at the bottom and 1 at the top. */
export function levelPosition(priceMinor: bigint, lowMinor: bigint, highMinor: bigint): number | null {
  if (highMinor <= lowMinor) return null;
  // Off-scale levels are not clamped to an edge: a line pinned to the top of the
  // chart reads as a level at the high, which it is not.
  if (priceMinor < lowMinor || priceMinor > highMinor) return null;
  return Number(priceMinor - lowMinor) / Number(highMinor - lowMinor);
}
