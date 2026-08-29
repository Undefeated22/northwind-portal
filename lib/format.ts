/**
 * Money is carried as signed minor units + currency, never as a float.
 * Formatting is the only place the two are recombined.
 */
export type Money = { minor: bigint; currency: string; scale?: number };

export const money = (minor: bigint | number, currency = "USD", scale = 2): Money => ({
  minor: typeof minor === "bigint" ? minor : BigInt(Math.round(minor * 10 ** scale)),
  currency,
  scale,
});

const nf = (currency: string, scale: number, signed: boolean) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
    signDisplay: signed ? "always" : "auto",
  });

export function formatMoney(m: Money, opts: { signed?: boolean } = {}) {
  const scale = m.scale ?? 2;
  const value = Number(m.minor) / 10 ** scale;
  return nf(m.currency, scale, opts.signed ?? false).format(value);
}

/** Bare figure without the currency symbol — for columns that carry it in the header. */
export function formatAmount(m: Money, opts: { signed?: boolean } = {}) {
  const scale = m.scale ?? 2;
  const value = Number(m.minor) / 10 ** scale;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
    signDisplay: opts.signed ? "always" : "auto",
  }).format(value);
}

export const toNumber = (m: Money) => Number(m.minor) / 10 ** (m.scale ?? 2);

export function formatPercent(value: number, digits = 2, signed = false) {
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: signed ? "always" : "auto",
  }).format(value / 100);
}

export function formatCompact(value: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

/**
 * Timestamps carry an explicit zone.
 *
 * Without one, Intl uses the runtime's zone — which is the SERVER's during a
 * server render and the VIEWER's after hydration, so the same row can show two
 * different times. It also made the timezone preference on /app/settings a
 * control that saved a value nothing read.
 *
 * Callers that have the signed-in user pass `user.timezone`. The default is UTC
 * rather than the runtime's zone, so an omitted argument is at least stable.
 */
const DEFAULT_TZ = "UTC";

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dateTimeFormatter(timeZone: string) {
  let f = dtfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      year: "numeric", month: "short", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false, timeZone,
    });
    dtfCache.set(timeZone, f);
  }
  return f;
}

export const formatDateTime = (d: Date | string, timeZone: string = DEFAULT_TZ) =>
  dateTimeFormatter(timeZone).format(typeof d === "string" ? new Date(d) : d).replace(",", "");

const dfCache = new Map<string, Intl.DateTimeFormat>();
export const formatDate = (d: Date | string, timeZone: string = DEFAULT_TZ) => {
  let f = dfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "short", day: "2-digit", timeZone });
    dfCache.set(timeZone, f);
  }
  return f.format(typeof d === "string" ? new Date(d) : d);
};

/** "3 min ago" / "in 2 days" — for notifications and countdowns. */
/**
 * Relative time against an explicit clock.
 *
 * `nowMs` exists because this is called inside client components that are
 * server-rendered first: reading Date.now() in both places produces two
 * different strings for the same row and React reports a hydration mismatch.
 * Server components can omit it — they render once.
 */
export function formatRelative(d: Date | string, nowMs?: number) {
  const then = (typeof d === "string" ? new Date(d) : d).getTime();
  const diff = then - (nowMs ?? Date.now());
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000], ["hour", 3_600_000], ["minute", 60_000], ["second", 1000],
  ];
  for (const [unit, ms] of units) {
    if (abs >= ms || unit === "second") return rtf.format(Math.round(diff / ms), unit);
  }
  return "";
}

export type Direction = "up" | "down" | "flat";
export const direction = (n: number): Direction => (n > 0 ? "up" : n < 0 ? "down" : "flat");
