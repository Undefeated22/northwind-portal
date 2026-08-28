"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireFundingEligible, GateError } from "@/lib/auth/dal";
import { formatAccount } from "./withdrawal";

export type TransferResult =
  | { ok: true; reference: string }
  | { ok: false; error: string };

const input = z.object({
  fromAccountId: z.string().min(1),
  toAccountId: z.string().min(1),
  /** Minor units as a string, so no float crosses the wire. */
  amountMinor: z.string().regex(/^\d+$/, "Invalid amount"),
});

/**
 * Move settled funds between two of the client's own accounts.
 *
 * Double-entry: one debit leg and one credit leg sharing a transactionId, so the
 * two sides of the movement are linked and each account's balance stays derived
 * from its own entries.
 */
export async function submitTransfer(raw: unknown): Promise<TransferResult> {
  try {
    await requireFundingEligible();
  } catch (e) {
    if (e instanceof GateError) return { ok: false, error: "Verification is required before transferring." };
    throw e;
  }

  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const { fromAccountId, toAccountId, amountMinor: amountRaw } = parsed.data;

  if (fromAccountId === toAccountId) {
    return { ok: false, error: "Choose two different accounts." };
  }

  const user = await requireFundingEligible();
  const amountMinor = BigInt(amountRaw);
  if (amountMinor <= 0n) return { ok: false, error: "Enter an amount greater than zero." };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  try {
    const reference = await db.$transaction(async (tx) => {
      // Both accounts are re-fetched under the caller's ownership inside the
      // transaction, so an id from the client can never address someone else's
      // account and a concurrent movement cannot race the balance check.
      const accounts = await tx.tradingAccount.findMany({
        where: { id: { in: [fromAccountId, toAccountId] }, userId: user.id },
        select: {
          id: true, number: true, nickname: true, currency: true, scale: true, kind: true,
          ledgerEntries: { select: { amountMinor: true } },
          positions: { where: { closedAt: null }, select: { marginMinor: true, unrealisedPnlMinor: true } },
        },
      });
      const from = accounts.find((a) => a.id === fromAccountId);
      const to = accounts.find((a) => a.id === toAccountId);
      if (!from || !to) throw new Error("NO_ACCOUNT");

      // A demo account is a sandbox, and its balance is invented. Letting it
      // fund a live account would turn simulated capital into a withdrawable
      // balance, and then into a payout request — through the ordinary UI, with
      // no tampering. The boundary holds in BOTH directions: a live account
      // topping up a demo one would quietly destroy real money.
      if (from.kind === "DEMO" || to.kind === "DEMO") {
        throw new Error("DEMO:A demo account cannot transfer to or from a live account. Its balance is simulated.");
      }

      // A cross-currency transfer needs a rate. Rather than invent one silently,
      // refuse it — a wrong rate here is a real loss.
      if (from.currency !== to.currency) {
        throw new Error("CURRENCY:Transfers between accounts in different currencies are not available yet.");
      }

      const balance = from.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
      const floating = from.positions.reduce((n, p) => n + p.unrealisedPnlMinor, 0n);
      const usedMargin = from.positions.reduce((n, p) => n + p.marginMinor, 0n);
      const freeMargin = balance + floating - usedMargin;

      if (amountMinor > freeMargin) {
        throw new Error(
          `FUNDS:That is more than the free margin on ${from.nickname}. ` +
          `The most you can move is ${formatAccount(freeMargin, from.currency)}.`,
        );
      }

      const ref = `TRF-${from.number}-${Date.now().toString(36).toUpperCase().slice(-6)}`;
      const transaction = await tx.transaction.create({
        data: { userId: user.id, reference: ref, kind: "INTERNAL_TRANSFER", status: "COMPLETED" },
      });

      await tx.internalTransfer.create({
        data: {
          userId: user.id,
          fromAccountId: from.id,
          toAccountId: to.id,
          transactionId: transaction.id,
          amountMinor,
          currency: from.currency,
          scale: from.scale,
          feeMinor: 0n,
          // Same currency, so the rate is exactly one — stored as an integer
          // ratio rather than a float.
          rateNumerator: 1n,
          rateDenominator: 1n,
          status: "COMPLETED",
        },
      });

      // The two legs share a transactionId, so they can always be reconciled.
      await tx.ledgerEntry.createMany({
        data: [
          {
            accountId: from.id, amountMinor: -amountMinor,
            currency: from.currency, scale: from.scale,
            kind: "TRANSFER_OUT", transactionId: transaction.id,
          },
          {
            accountId: to.id, amountMinor,
            currency: to.currency, scale: to.scale,
            kind: "TRANSFER_IN", transactionId: transaction.id,
          },
        ],
      });

      await tx.notification.create({
        data: {
          userId: user.id, channel: "FUNDING",
          title: "Transfer completed",
          body: `${formatAccount(amountMinor, from.currency)} moved from ${from.nickname} to ${to.nickname}.`,
          actionUrl: "/app/funding/history",
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "transfer.completed",
          entityType: "InternalTransfer", entityId: transaction.id,
          after: { amountMinor: amountMinor.toString(), from: from.number, to: to.number },
          ip,
        },
      });

      return ref;
    });

    revalidatePath("/app/funding", "layout");
    revalidatePath("/app");
    return { ok: true, reference };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "NO_ACCOUNT") return { ok: false, error: "One of those accounts is not yours." };
    if (m.startsWith("FUNDS:")) return { ok: false, error: m.slice(6) };
    if (m.startsWith("CURRENCY:")) return { ok: false, error: m.slice(9) };
    if (m.startsWith("DEMO:")) return { ok: false, error: m.slice(5) };
    return { ok: false, error: "The transfer could not be completed. Nothing was moved." };
  }
}
