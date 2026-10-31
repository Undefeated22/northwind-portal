import { realisedPnlMinor, type Instrument, type OpenPosition } from "./position";

/**
 * Mark-to-market: what an open position is worth at the current quote.
 *
 * Pure, so `checks/mark.mts` can exercise it without a feed or a database.
 * The stored `Position.unrealisedPnlMinor` is only the mark at the last FILL;
 * everything that shows equity or decides free margin values the position here,
 * at a live quote, instead.
 *
 * - A long is marked at the BID and a short at the ASK — the price the position
 *   could actually be closed at. Marking at the mid would credit the client half
 *   a spread they could never realise.
 * - Truncated toward zero, exactly like realised P&L, because it IS the realised
 *   P&L of closing now.
 * - A quote whose scale disagrees with the instrument is refused (null): assuming
 *   one is a ten-fold mispricing.
 */

export type MarkQuote = { bidMinor: bigint; askMinor: bigint; scale: number };

export function markPosition(
  position: OpenPosition,
  quote: MarkQuote,
  inst: Instrument,
  accountScale: number,
): bigint | null {
  if (position.netVolumeMinor === 0n) return 0n;
  if (quote.scale !== inst.priceScale) return null;
  const long = position.netVolumeMinor > 0n;
  const exit = long ? quote.bidMinor : quote.askMinor;
  const volume = long ? position.netVolumeMinor : -position.netVolumeMinor;
  return realisedPnlMinor(position.averagePriceMinor, exit, volume, long, inst, accountScale);
}

/**
 * A mark is valid for one position AT one size. Keying by both means a mark
 * taken before a transaction cannot be applied to a position a concurrent order
 * has since resized — the lookup misses and the caller refuses instead.
 */
export const markKey = (positionId: string, netVolumeMinor: bigint) => `${positionId}:${netVolumeMinor}`;

/**
 * Floating P&L across positions, or null if ANY of them has no live mark.
 * A money decision made on a partial sum would treat an unpriced loss as zero.
 */
export function floatingFromMarks(
  positions: { id: string; netVolumeMinor: bigint }[],
  marks: ReadonlyMap<string, bigint>,
): bigint | null {
  let total = 0n;
  for (const p of positions) {
    const m = marks.get(markKey(p.id, p.netVolumeMinor));
    if (m === undefined) return null;
    total += m;
  }
  return total;
}
