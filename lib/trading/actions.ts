"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { mockMarketDataProvider } from "@/lib/providers/market-data";
import { marginRequiredMinor, validateVolume, validateProtection, lots } from "./margin";
import { applyFill, realisedPnlMinor } from "./position";

export type OrderResult =
  | { ok: true; message: string; orderId: string }
  | { ok: false; error: string };

const input = z.object({
  accountId: z.string().min(1),
  symbol: z.string().min(1).max(20),
  side: z.enum(["BUY", "SELL"]),
  type: z.enum(["MARKET", "LIMIT", "STOP"]),
  /** Minor units as strings. No float crosses the wire, and none is parsed from one. */
  volumeMinor: z.string().regex(/^\d+$/, "Enter a volume."),
  limitPriceMinor: z.string().regex(/^\d+$/).nullable().optional(),
  stopLossMinor: z.string().regex(/^\d+$/).nullable().optional(),
  takeProfitMinor: z.string().regex(/^\d+$/).nullable().optional(),
});

const bigOrNull = (v: string | null | undefined): bigint | null =>
  v === null || v === undefined || v === "" ? null : BigInt(v);

/**
 * Place an order against the client's own account.
 *
 * A MARKET order fills here, at the current quote, and moves the position. A
 * LIMIT or STOP order is recorded as WORKING and left alone — nothing in this
 * prototype watches the tape to trigger it, and pretending otherwise would put
 * a fill on the record that never happened.
 *
 * Ownership, margin and the venue's size rules are all re-checked inside the
 * transaction. An accountId from the browser is never trusted to be the
 * caller's, and a margin check made before the transaction can be raced.
 */
export async function submitOrder(raw: unknown): Promise<OrderResult> {
  const user = await requireUser();

  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid order." };
  const p = parsed.data;

  const volumeMinor = BigInt(p.volumeMinor);
  const limit = bigOrNull(p.limitPriceMinor);
  const stopLoss = bigOrNull(p.stopLossMinor);
  const takeProfit = bigOrNull(p.takeProfitMinor);

  if (p.type !== "MARKET" && limit === null) {
    return { ok: false, error: "A limit or stop order needs a price." };
  }

  // The quote is a provider call, so it happens before the transaction rather
  // than holding a database lock across the network.
  let quotePriceMinor: bigint;
  // Optional on Money. Left undefined rather than defaulted: an assumed scale
  // is a ten-fold mispricing, so the check below refuses instead.
  let quoteScale: number | undefined;
  try {
    const [quote] = await mockMarketDataProvider.getQuotes([p.symbol]);
    if (!quote) return { ok: false, error: `No price available for ${p.symbol}.` };
    // Buy at the ask, sell at the bid. The spread is the cost of crossing it,
    // and quoting both sides at the mid would understate every entry.
    quotePriceMinor = p.side === "BUY" ? quote.ask.minor : quote.bid.minor;
    quoteScale = p.side === "BUY" ? quote.ask.scale : quote.bid.scale;
  } catch {
    return { ok: false, error: "The price feed did not answer. No order was placed." };
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const account = await tx.tradingAccount.findFirst({
        where: { id: p.accountId, userId: user.id },
        select: {
          id: true, number: true, currency: true, scale: true, leverage: true, status: true,
          ledgerEntries: { select: { amountMinor: true } },
          positions: {
            where: { closedAt: null },
            select: {
              id: true, instrumentId: true, netVolumeMinor: true,
              averagePriceMinor: true, marginMinor: true, unrealisedPnlMinor: true,
            },
          },
        },
      });
      if (!account) throw new Error("REFUSE:That account is not available.");
      if (account.status !== "ACTIVE") {
        throw new Error(`REFUSE:Account ${account.number} is ${account.status.toLowerCase()} and cannot trade.`);
      }

      const instrument = await tx.instrument.findUnique({
        where: { symbol: p.symbol },
        select: {
          id: true, symbol: true, quoteCurrency: true, isActive: true,
          priceScale: true, volumeScale: true, contractSize: true,
          minVolumeMinor: true, maxVolumeMinor: true, stepVolumeMinor: true,
        },
      });
      if (!instrument || !instrument.isActive) {
        throw new Error(`REFUSE:${p.symbol} is not tradable on this account.`);
      }
      // No FX table, so no cross-currency fills. Refusing beats a rate we made up.
      if (instrument.quoteCurrency !== account.currency) {
        throw new Error(
          `REFUSE:${instrument.symbol} settles in ${instrument.quoteCurrency}, and this account is ${account.currency}. Cross-currency orders are not available.`,
        );
      }
      // A quote whose scale disagrees with the instrument would silently misprice
      // by a factor of ten. Refuse rather than reconcile it here.
      if (quoteScale !== instrument.priceScale) {
        throw new Error("REFUSE:The price feed disagrees with the instrument's precision. No order was placed.");
      }

      const sizeError = validateVolume(volumeMinor, instrument);
      if (sizeError) throw new Error(`REFUSE:${sizeError}`);

      const entryMinor = p.type === "MARKET" ? quotePriceMinor : limit!;
      const bracketError = validateProtection(p.side, entryMinor, stopLoss, takeProfit);
      if (bracketError) throw new Error(`REFUSE:${bracketError}`);

      const required = marginRequiredMinor({
        volumeMinor,
        volumeScale: instrument.volumeScale,
        contractSize: instrument.contractSize,
        priceMinor: entryMinor,
        priceScale: instrument.priceScale,
        leverage: account.leverage,
        accountScale: account.scale,
      });

      const balance = account.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
      const floating = account.positions.reduce((n, x) => n + x.unrealisedPnlMinor, 0n);
      const usedMargin = account.positions.reduce((n, x) => n + x.marginMinor, 0n);
      const freeMargin = balance + floating - usedMargin;

      const existing = account.positions.find((x) => x.instrumentId === instrument.id) ?? null;

      // What this fill would leave behind, so the margin test can be made
      // against the RESULTING position rather than guessed from the side.
      //
      // The previous rule asked only whether the fill opposed the open position
      // and skipped the test when it did. Selling ten lots against a one-lot
      // long is opposing, so it skipped — and then opened a nine-lot short that
      // never faced a margin check at all. Direction does not decide whether
      // exposure grows; size does.
      const projected = p.type === "MARKET"
        ? applyFill(
            existing ? { netVolumeMinor: existing.netVolumeMinor, averagePriceMinor: existing.averagePriceMinor } : null,
            { side: p.side, volumeMinor, priceMinor: quotePriceMinor },
            instrument,
            account.leverage,
            account.scale,
          )
        : null;

      // A pending order holds no margin until it fills, but one the account
      // could not afford today is refused rather than left to fail later.
      const currentMargin = existing?.marginMinor ?? 0n;
      const additionalMargin = projected ? projected.marginMinor - currentMargin : required;

      if (additionalMargin > freeMargin) {
        const short = additionalMargin - freeMargin;
        throw new Error(
          `REFUSE:Not enough free margin. ${lots(volumeMinor, instrument.volumeScale)} lots of ${instrument.symbol} needs ${money(additionalMargin, account.scale)} ${account.currency}, and ${money(freeMargin, account.scale)} is free — ${money(short, account.scale)} short.`,
        );
      }

      const order = await tx.order.create({
        data: {
          accountId: account.id,
          instrumentId: instrument.id,
          side: p.side,
          type: p.type,
          status: p.type === "MARKET" ? "FILLED" : "WORKING",
          requestedVolumeMinor: volumeMinor,
          filledVolumeMinor: p.type === "MARKET" ? volumeMinor : 0n,
          limitPriceMinor: p.type === "LIMIT" ? limit : null,
          stopPriceMinor: p.type === "STOP" ? limit : null,
          stopLossMinor: stopLoss,
          takeProfitMinor: takeProfit,
          closedAt: p.type === "MARKET" ? new Date() : null,
          timeInForce: "GTC",
        },
        select: { id: true },
      });

      // A resting order has no fill, no position and no P&L. Recording one would
      // be inventing an execution.
      if (p.type !== "MARKET") {
        return {
          orderId: order.id,
          message: `${p.side === "BUY" ? "Buy" : "Sell"} ${lots(volumeMinor, instrument.volumeScale)} ${instrument.symbol} working at ${priceText(limit!, instrument.priceScale)}.`,
        };
      }

      // Already computed above for the margin test; recomputing it risks the
      // two disagreeing.
      const outcome = projected!;

      await tx.trade.create({
        data: {
          accountId: account.id,
          orderId: order.id,
          instrumentId: instrument.id,
          executedVolumeMinor: volumeMinor,
          executedPriceMinor: quotePriceMinor,
          currency: account.currency,
          scale: account.scale,
          executedAt: new Date(),
        },
      });

      if (outcome.position === null && existing) {
        await tx.position.update({
          where: { id: existing.id },
          data: { netVolumeMinor: 0n, marginMinor: 0n, unrealisedPnlMinor: 0n, closedAt: new Date() },
        });
      } else if (existing) {
        await tx.position.update({
          where: { id: existing.id },
          data: {
            netVolumeMinor: outcome.position!.netVolumeMinor,
            averagePriceMinor: outcome.position!.averagePriceMinor,
            marginMinor: outcome.marginMinor,
            // Marked at the price this fill traded at. Zeroing it was only
            // right when the average moved TO the fill price — opening or
            // reversing. After a partial close the remainder keeps its original
            // entry, so it carries real unrealised P&L, and writing zero
            // invented or destroyed exactly that much free margin.
            unrealisedPnlMinor: realisedPnlMinor(
              outcome.position!.averagePriceMinor,
              quotePriceMinor,
              outcome.position!.netVolumeMinor < 0n ? -outcome.position!.netVolumeMinor : outcome.position!.netVolumeMinor,
              outcome.position!.netVolumeMinor > 0n,
              instrument,
              account.scale,
            ),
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

      const verb = outcome.position === null ? "closed" : outcome.reversed ? "reversed" : "filled";
      const pnlText = outcome.realisedPnlMinor !== 0n
        ? ` Realised ${money(outcome.realisedPnlMinor, account.scale)} ${account.currency}.`
        : "";
      return {
        orderId: order.id,
        message: `${lots(volumeMinor, instrument.volumeScale)} ${instrument.symbol} ${verb} at ${priceText(quotePriceMinor, instrument.priceScale)}.${pnlText}`,
      };
    });

    revalidatePath("/app", "layout");
    revalidatePath("/admin", "layout");
    return { ok: true, ...result };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg.startsWith("REFUSE:")) return { ok: false, error: msg.slice(7) };
    return { ok: false, error: "The order was not placed." };
  }
}

/** Signed minor units to a readable figure. Integer in, string out. */
function money(minor: bigint, scale: number): string {
  const neg = minor < 0n;
  const abs = neg ? -minor : minor;
  const d = 10n ** BigInt(scale);
  const whole = (abs / d).toLocaleString("en-US");
  const frac = scale > 0 ? `.${(abs % d).toString().padStart(scale, "0")}` : "";
  return `${neg ? "−" : ""}${whole}${frac}`;
}

function priceText(minor: bigint, scale: number): string {
  const d = 10n ** BigInt(scale);
  return `${minor / d}.${(minor % d).toString().padStart(scale, "0")}`;
}
