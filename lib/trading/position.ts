import { marginRequiredMinor } from "./margin";

/**
 * What a fill does to a position.
 *
 * Netting, not hedging: one position per instrument per account, with a signed
 * volume. Buying against a short reduces it rather than opening a second row —
 * which is what `Position.netVolumeMinor` means in the schema.
 *
 * Pure. The caller writes the rows; everything decided here is arithmetic, so
 * it can be checked without a database.
 */

export type Instrument = {
  contractSize: bigint;
  priceScale: number;
  volumeScale: number;
};

export type OpenPosition = {
  /** Signed: positive long, negative short. */
  netVolumeMinor: bigint;
  averagePriceMinor: bigint;
};

export type Fill = {
  side: "BUY" | "SELL";
  /** Always positive; the side carries the direction. */
  volumeMinor: bigint;
  priceMinor: bigint;
};

export type FillOutcome = {
  /** The position after the fill. Null means it closed out completely. */
  position: OpenPosition | null;
  /** Signed, in account minor units. Zero unless something was closed. */
  realisedPnlMinor: bigint;
  /** Margin the resulting position needs. Zero when flat. */
  marginMinor: bigint;
  /** True when the fill crossed through flat and opened the other way. */
  reversed: boolean;
};

const abs = (v: bigint) => (v < 0n ? -v : v);

/**
 * Profit on `volumeMinor` closed at `exit` having been opened at `entry`.
 *
 * Signed by direction: a long profits when the exit is higher, a short when it
 * is lower. Truncates toward zero — a fraction of a cent belongs to neither
 * party, and rounding it to the client would mint money.
 */
export function realisedPnlMinor(
  entryMinor: bigint,
  exitMinor: bigint,
  volumeMinor: bigint,
  longward: boolean,
  inst: Instrument,
  accountScale: number,
): bigint {
  const move = longward ? exitMinor - entryMinor : entryMinor - exitMinor;
  const numerator = move * volumeMinor * inst.contractSize * 10n ** BigInt(accountScale);
  const denominator = 10n ** BigInt(inst.priceScale) * 10n ** BigInt(inst.volumeScale);
  return numerator / denominator;
}

export function applyFill(
  existing: OpenPosition | null,
  fill: Fill,
  inst: Instrument,
  leverage: number,
  accountScale: number,
): FillOutcome {
  const delta = fill.side === "BUY" ? fill.volumeMinor : -fill.volumeMinor;
  const margin = (netVolumeMinor: bigint, priceMinor: bigint) =>
    marginRequiredMinor({
      volumeMinor: abs(netVolumeMinor),
      volumeScale: inst.volumeScale,
      contractSize: inst.contractSize,
      priceMinor,
      priceScale: inst.priceScale,
      leverage,
      accountScale,
    });

  // Nothing open, or flat: this fill opens the position.
  if (!existing || existing.netVolumeMinor === 0n) {
    return {
      position: { netVolumeMinor: delta, averagePriceMinor: fill.priceMinor },
      realisedPnlMinor: 0n,
      marginMinor: margin(delta, fill.priceMinor),
      reversed: false,
    };
  }

  const net = existing.netVolumeMinor;
  const sameDirection = (net > 0n) === (delta > 0n);

  // Adding to the position: volume-weighted average entry, nothing realised.
  if (sameDirection) {
    const newNet = net + delta;
    const weighted =
      (abs(net) * existing.averagePriceMinor + abs(delta) * fill.priceMinor) / (abs(net) + abs(delta));
    return {
      position: { netVolumeMinor: newNet, averagePriceMinor: weighted },
      realisedPnlMinor: 0n,
      marginMinor: margin(newNet, weighted),
      reversed: false,
    };
  }

  // Opposing fill: it closes against the existing average.
  const closing = abs(delta) < abs(net) ? abs(delta) : abs(net);
  const pnl = realisedPnlMinor(
    existing.averagePriceMinor, fill.priceMinor, closing, net > 0n, inst, accountScale,
  );
  const newNet = net + delta;

  // Closed out exactly.
  if (newNet === 0n) {
    return { position: null, realisedPnlMinor: pnl, marginMinor: 0n, reversed: false };
  }

  // Partially closed: the remainder keeps its original entry price. Re-averaging
  // here would silently rewrite the cost basis of volume that never traded.
  if ((newNet > 0n) === (net > 0n)) {
    return {
      position: { netVolumeMinor: newNet, averagePriceMinor: existing.averagePriceMinor },
      realisedPnlMinor: pnl,
      marginMinor: margin(newNet, existing.averagePriceMinor),
      reversed: false,
    };
  }

  // Crossed through flat: the old side is closed and the excess opens the other
  // way, priced at this fill.
  return {
    position: { netVolumeMinor: newNet, averagePriceMinor: fill.priceMinor },
    realisedPnlMinor: pnl,
    marginMinor: margin(newNet, fill.priceMinor),
    reversed: true,
  };
}
