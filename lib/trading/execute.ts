import "server-only";
import type { db } from "@/lib/db";
import { applyFill, realisedPnlMinor, type FillOutcome } from "./position";
import { lots } from "./margin";

/**
 * Persist one fill — the ONLY place a fill touches the books.
 *
 * A client's market order and every engine execution (a triggered limit or
 * stop, a stop loss, a take profit, a stop-out) come through here, so netting,
 * margin, realised P&L and the ledger behave identically whoever pulled the
 * trigger. `lib/trading/position.ts` decides the arithmetic; this writes it.
 *
 * Must run inside the caller's transaction, against a position the caller read
 * in that same transaction.
 */

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export type FillAccount = { id: string; currency: string; scale: number; leverage: number };
export type FillInstrument = {
  id: string; symbol: string; priceScale: number; volumeScale: number; contractSize: bigint;
};
export type HeldPosition = {
  id: string; netVolumeMinor: bigint; averagePriceMinor: bigint; marginMinor: bigint;
};
/** Protective levels an order asks for. Null means "not set by this order". */
export type Protection = { stopLossMinor: bigint | null; takeProfitMinor: bigint | null };

export async function persistFill(
  tx: Tx,
  a: {
    account: FillAccount;
    instrument: FillInstrument;
    existing: HeldPosition | null;
    side: "BUY" | "SELL";
    volumeMinor: bigint;
    priceMinor: bigint;
    orderId: string;
    protection?: Protection;
    /** Pass when already computed for a margin test, so the two cannot disagree. */
    outcome?: FillOutcome;
  },
): Promise<FillOutcome> {
  const { account, instrument, existing, side, volumeMinor, priceMinor } = a;
  const outcome = a.outcome ?? applyFill(
    existing ? { netVolumeMinor: existing.netVolumeMinor, averagePriceMinor: existing.averagePriceMinor } : null,
    { side, volumeMinor, priceMinor },
    instrument,
    account.leverage,
    account.scale,
  );
  const now = new Date();

  await tx.trade.create({
    data: {
      accountId: account.id,
      orderId: a.orderId,
      instrumentId: instrument.id,
      executedVolumeMinor: volumeMinor,
      executedPriceMinor: priceMinor,
      currency: account.currency,
      scale: account.scale,
      executedAt: now,
    },
  });

  // Protective levels follow the position, not the order that set them:
  //   new or reversed — the order's levels (a reversal's old levels guarded the
  //                     other direction, so they are dropped);
  //   added to        — the order's levels where it set them, the old ones otherwise;
  //   reduced         — unchanged.
  const asked = a.protection ?? { stopLossMinor: null, takeProfitMinor: null };
  const sameDirection = existing !== null && outcome.position !== null && !outcome.reversed &&
    (existing.netVolumeMinor > 0n) === (side === "BUY");

  if (outcome.position === null && existing) {
    await tx.position.update({
      where: { id: existing.id },
      data: {
        netVolumeMinor: 0n, marginMinor: 0n, unrealisedPnlMinor: 0n, closedAt: now,
        stopLossMinor: null, takeProfitMinor: null,
      },
    });
  } else if (existing) {
    const levels = outcome.reversed
      ? { stopLossMinor: asked.stopLossMinor, takeProfitMinor: asked.takeProfitMinor }
      : sameDirection
        ? {
            ...(asked.stopLossMinor !== null && { stopLossMinor: asked.stopLossMinor }),
            ...(asked.takeProfitMinor !== null && { takeProfitMinor: asked.takeProfitMinor }),
          }
        : {};
    const held = outcome.position!;
    await tx.position.update({
      where: { id: existing.id },
      data: {
        netVolumeMinor: held.netVolumeMinor,
        averagePriceMinor: held.averagePriceMinor,
        marginMinor: outcome.marginMinor,
        // Marked at the price this fill traded at. After a partial close the
        // remainder keeps its original entry, so it carries real unrealised P&L.
        unrealisedPnlMinor: realisedPnlMinor(
          held.averagePriceMinor,
          priceMinor,
          held.netVolumeMinor < 0n ? -held.netVolumeMinor : held.netVolumeMinor,
          held.netVolumeMinor > 0n,
          instrument,
          account.scale,
        ),
        ...levels,
      },
    });
  } else {
    await tx.position.create({
      data: {
        accountId: account.id,
        instrumentId: instrument.id,
        netVolumeMinor: outcome.position!.netVolumeMinor,
        averagePriceMinor: outcome.position!.averagePriceMinor,
        marginMinor: outcome.marginMinor,
        currency: account.currency,
        scale: account.scale,
        stopLossMinor: asked.stopLossMinor,
        takeProfitMinor: asked.takeProfitMinor,
      },
    });
  }

  // Realised P&L is cash. It belongs in the ledger, where the balance is
  // derived from, not folded into a position column.
  if (outcome.realisedPnlMinor !== 0n) {
    await tx.ledgerEntry.create({
      data: {
        accountId: account.id,
        amountMinor: outcome.realisedPnlMinor,
        currency: account.currency,
        scale: account.scale,
        kind: "PNL",
        memo: `${instrument.symbol} ${outcome.realisedPnlMinor > 0n ? "profit" : "loss"} on ${lots(volumeMinor, instrument.volumeScale)} lots`,
      },
    });
  }

  return outcome;
}

/** Signed minor units to a readable figure. Integer in, string out. */
export function moneyText(minor: bigint, scale: number): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const d = 10n ** BigInt(scale);
  const whole = (abs / d).toLocaleString("en-US");
  const frac = scale > 0 ? `.${(abs % d).toString().padStart(scale, "0")}` : "";
  return `${neg ? "−" : ""}${whole}${frac}`;
}

export function priceText(minor: bigint, scale: number): string {
  if (scale === 0) return minor.toString();
  const d = 10n ** BigInt(scale);
  return `${minor / d}.${(minor % d).toString().padStart(scale, "0")}`;
}
