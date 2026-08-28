/**
 * Rendering a metric value.
 *
 * Kept out of the component (and out of any "server-only" module) so the money
 * path can be exercised by a check. Integer in, string out — a MONEY_MINOR
 * value is never routed through a float, so a balance past 2^53 still prints
 * exactly.
 */
export function formatValue(value: bigint, unit: string, currency: string | null, scale: number): string {
  switch (unit) {
    case "MONEY_MINOR": {
      const neg = value < 0n;
      const abs = neg ? -value : value;
      const digits = abs.toString().padStart(scale + 1, "0");
      const whole = BigInt(digits.slice(0, digits.length - scale)).toLocaleString("en-US");
      const frac = scale > 0 ? `.${digits.slice(digits.length - scale)}` : "";
      return `${neg ? "−" : ""}${whole}${frac}${currency ? ` ${currency}` : ""}`;
    }
    case "PERCENT_BPS":
      return `${(Number(value) / 100).toFixed(2)}%`;
    case "RATIO":
      return (Number(value) / 10 ** (scale || 5)).toFixed(scale || 5);
    case "DURATION_MS":
      return `${(Number(value) / 1000).toFixed(1)}s`;
    default:
      return Number(value).toLocaleString("en-US");
  }
}

/** For plotting only. A chart pixel does not need integer precision; a figure does. */
export const toNumber = (v: bigint, unit: string, scale: number) =>
  unit === "MONEY_MINOR" || unit === "RATIO" ? Number(v) / 10 ** scale : Number(v);
