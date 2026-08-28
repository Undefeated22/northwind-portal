/**
 * Order sizing and margin, in integers.
 *
 * Every figure here is minor units of some currency and never becomes a float.
 * A margin number that is wrong by a cent is a margin call that should not have
 * happened, so the arithmetic is done once, at full width, and divided last.
 *
 * No FX. Callers must refuse an instrument whose quote currency is not the
 * account's — inventing a rate is the failure this codebase does not make.
 */

export type Sizing = {
  /** Minor units of volume, e.g. 150 at volumeScale 2 is 1.50 lots. */
  volumeMinor: bigint;
  volumeScale: number;
  /** Base-currency units per 1.0 lot. 100000 for standard FX, 100 for gold. */
  contractSize: bigint;
  /** Price in the instrument's own scale. */
  priceMinor: bigint;
  priceScale: number;
  /** Account leverage denominator: 200 means 1:200. */
  leverage: number;
  /** Minor-unit scale of the account currency. */
  accountScale: number;
};

const pow10 = (n: number): bigint => 10n ** BigInt(n);

/** Rounds away from zero, so margin is never under-collateralised by truncation. */
function divAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new Error("divide by zero");
  const neg = (numerator < 0n) !== (denominator < 0n);
  const a = numerator < 0n ? -numerator : numerator;
  const b = denominator < 0n ? -denominator : denominator;
  const q = (a + b - 1n) / b;
  return neg ? -q : q;
}

/**
 * Contract value in the QUOTE currency, in that currency's minor units.
 *
 *   lots x contractSize x price
 *
 * Multiplied out before any division, so a small volume on a high-priced
 * instrument does not truncate to zero on the way through.
 */
export function notionalMinor(s: Sizing): bigint {
  const numerator = s.volumeMinor * s.contractSize * s.priceMinor * pow10(s.accountScale);
  const denominator = pow10(s.volumeScale) * pow10(s.priceScale);
  return divAwayFromZero(numerator, denominator);
}

/** Notional divided by leverage. Rounded up: the client posts the extra cent, not the book. */
export function marginRequiredMinor(s: Sizing): bigint {
  if (s.leverage <= 0) throw new Error("leverage must be positive");
  const numerator = s.volumeMinor * s.contractSize * s.priceMinor * pow10(s.accountScale);
  const denominator = pow10(s.volumeScale) * pow10(s.priceScale) * BigInt(s.leverage);
  return divAwayFromZero(numerator, denominator);
}

export type VolumeRule = {
  minVolumeMinor: bigint;
  maxVolumeMinor: bigint;
  stepVolumeMinor: bigint;
  volumeScale: number;
};

/** Human-readable lots from minor volume, for messages. */
export const lots = (volumeMinor: bigint, volumeScale: number): string => {
  const d = pow10(volumeScale);
  const whole = volumeMinor / d;
  const frac = (volumeMinor < 0n ? -volumeMinor : volumeMinor) % d;
  return volumeScale > 0
    ? `${whole}.${frac.toString().padStart(volumeScale, "0")}`
    : whole.toString();
};

/**
 * The venue's own size rules. Returned as a message rather than thrown: a size
 * the venue will not take is the client's mistake to correct, not an exception.
 */
export function validateVolume(volumeMinor: bigint, r: VolumeRule): string | null {
  if (volumeMinor <= 0n) return "Enter a volume greater than zero.";
  if (volumeMinor < r.minVolumeMinor) {
    return `Minimum volume is ${lots(r.minVolumeMinor, r.volumeScale)} lots.`;
  }
  if (volumeMinor > r.maxVolumeMinor) {
    return `Maximum volume is ${lots(r.maxVolumeMinor, r.volumeScale)} lots.`;
  }
  if (r.stepVolumeMinor > 0n && volumeMinor % r.stepVolumeMinor !== 0n) {
    return `Volume must be a multiple of ${lots(r.stepVolumeMinor, r.volumeScale)} lots.`;
  }
  return null;
}

/**
 * Where a protective order may sit relative to the fill.
 *
 * A stop loss on the wrong side of the market is an instruction to close at a
 * profit, which is not what the field means and would fill instantly. The venue
 * would reject it; we say so before it is sent.
 */
export function validateProtection(
  side: "BUY" | "SELL",
  entryMinor: bigint,
  stopLossMinor: bigint | null,
  takeProfitMinor: bigint | null,
): string | null {
  if (stopLossMinor !== null) {
    if (stopLossMinor <= 0n) return "Stop loss must be a positive price.";
    if (side === "BUY" && stopLossMinor >= entryMinor) return "A buy's stop loss must sit below the entry price.";
    if (side === "SELL" && stopLossMinor <= entryMinor) return "A sell's stop loss must sit above the entry price.";
  }
  if (takeProfitMinor !== null) {
    if (takeProfitMinor <= 0n) return "Take profit must be a positive price.";
    if (side === "BUY" && takeProfitMinor <= entryMinor) return "A buy's take profit must sit above the entry price.";
    if (side === "SELL" && takeProfitMinor >= entryMinor) return "A sell's take profit must sit below the entry price.";
  }
  return null;
}
