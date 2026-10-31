"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { marksForAccounts } from "@/lib/trading/live-marks";
import { floatingFromMarks } from "@/lib/trading/mark";
import { requireFundingEligible, GateError } from "@/lib/auth/dal";
import { verifyStepUp } from "@/lib/auth/step-up";
import { assetById } from "@/lib/demo/funding";
import { quoteWithdrawal, validateAddress, formatAccount } from "./withdrawal";

export type WithdrawResult =
  | { ok: true; reference: string; needsSecondApproval: boolean }
  | { ok: false; error: string };

const input = z.object({
  accountId: z.string().min(1),
  asset: z.string().min(1),
  network: z.string().min(1),
  destinationAddress: z.string().min(1).max(120),
  /** Account-currency minor units, as a string so no float crosses the wire. */
  amountMinor: z.string().regex(/^\d+$/, "Invalid amount"),
  /** Proof the client passed the security step. */
  securityCode: z.string().min(1),
});

/** Anything above this needs two staff approvals — mirrored in the admin action. */
const FOUR_EYES_THRESHOLD_MINOR = 1_000_000n;

/**
 * Submit a withdrawal.
 *
 * Everything the form checked is checked again here. A client that skips the UI
 * entirely and posts straight to this action hits the same gate, the same
 * balance test and the same rail limits.
 */
export async function submitWithdrawal(raw: unknown): Promise<WithdrawResult> {
  // THE gate, first, before anything is read or written.
  try {
    await requireFundingEligible();
  } catch (e) {
    if (e instanceof GateError) return { ok: false, error: "Verification is required before withdrawing." };
    throw e;
  }

  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const data = parsed.data;

  const user = await requireFundingEligible();
  const asset = assetById(data.asset);
  const network = asset?.networks.find((n) => n.id === data.network);
  if (!asset || !network) return { ok: false, error: "That asset or network is not available." };

  const addressError = validateAddress(data.destinationAddress, data.network);
  if (addressError) return { ok: false, error: addressError };

  // The enrolled factor, when there is one. Enrolment that changes no behaviour
  // is an inert control, and the security page was claiming this step checked it
  // while it compared against a fixed literal.
  const stepUp = await verifyStepUp(user.id, data.securityCode);
  if (!stepUp.ok) return { ok: false, error: stepUp.error };

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const amountMinor = BigInt(data.amountMinor);
  // Marked before the transaction; applied inside it (see floatingFromMarks).
  const marks = await marksForAccounts([data.accountId]);

  try {
    const result = await db.$transaction(async (tx) => {
      // Ownership AND balance are established inside the transaction, from the
      // ledger, so a concurrent withdrawal cannot race past the check.
      const account = await tx.tradingAccount.findFirst({
        where: { id: data.accountId, userId: user.id },
        select: {
          id: true, number: true, nickname: true, currency: true, scale: true, kind: true,
          ledgerEntries: { select: { amountMinor: true } },
          positions: { where: { closedAt: null }, select: { id: true, netVolumeMinor: true, marginMinor: true } },
        },
      });
      if (!account) throw new Error("NO_ACCOUNT");
      // A demo balance is invented, so it can never become a payout. The
      // withdraw PAGE filters demo accounts out of its picker, but a filtered
      // list is not a control — the id arrives from the browser and this is the
      // only place that can refuse it.
      if (account.kind === "DEMO") {
        throw new Error("DEMO:A demo account holds simulated funds and cannot be withdrawn from.");
      }

      const balance = account.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
      // Live: an unrealised loss must reduce what can leave the account. A
      // position without a live mark refuses the payout rather than counting
      // that loss as zero.
      const floating = floatingFromMarks(account.positions, marks);
      if (floating === null) throw new Error("MARKS:Live prices for your open positions are unavailable right now, so free margin cannot be confirmed. Nothing was changed — try again in a moment.");
      const usedMargin = account.positions.reduce((n, p) => n + p.marginMinor, 0n);
      const freeMargin = balance + floating - usedMargin;

      const quote = quoteWithdrawal({ amountMinor, freeMarginMinor: freeMargin, asset, network });
      if (!quote.ok) throw new Error(`QUOTE:${quote.message}`);

      const reference = `WDR-${account.number}-${Date.now().toString(36).toUpperCase().slice(-6)}`;

      const transaction = await tx.transaction.create({
        data: { userId: user.id, reference, kind: "WITHDRAWAL", status: "PENDING" },
      });

      const withdrawal = await tx.withdrawal.create({
        data: {
          userId: user.id,
          accountId: account.id,
          transactionId: transaction.id,
          asset: asset.id,
          network: network.id,
          destinationAddress: data.destinationAddress.trim(),
          amountMinor: quote.amountMinor,
          feeMinor: quote.feeMinor,
          currency: account.currency,
          scale: account.scale,
          requiredConfirmations: network.confirmations,
          status: "PENDING",
          securityConfirmedAt: new Date(),
        },
        select: { id: true },
      });

      // The debit is a ledger entry, so the balance stays derived. Amount and fee
      // are separate legs — a statement must be able to show them apart.
      await tx.ledgerEntry.create({
        data: {
          accountId: account.id, amountMinor: -quote.amountMinor,
          currency: account.currency, scale: account.scale,
          kind: "WITHDRAWAL", transactionId: transaction.id,
        },
      });
      if (quote.feeMinor > 0n) {
        await tx.ledgerEntry.create({
          data: {
            accountId: account.id, amountMinor: -quote.feeMinor,
            currency: account.currency, scale: account.scale,
            kind: "FEE", transactionId: transaction.id,
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: user.id, channel: "FUNDING",
          title: "Withdrawal submitted",
          body: `${formatAccount(quote.amountMinor, account.currency)} to ${asset.id} on ${network.label}. Awaiting review.`,
          actionUrl: "/app/funding/history",
        },
      });
      await tx.securityEvent.create({
        data: { userId: user.id, kind: "WITHDRAWAL_ADDRESS_USED", ip },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "withdrawal.submitted",
          entityType: "Withdrawal", entityId: withdrawal.id,
          after: { amountMinor: quote.amountMinor.toString(), asset: asset.id, network: network.id },
          ip,
        },
      });

      return { reference, needsSecondApproval: quote.amountMinor >= FOUR_EYES_THRESHOLD_MINOR };
    });

    revalidatePath("/app/funding", "layout");
    revalidatePath("/app");
    return { ok: true, ...result };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    if (message === "NO_ACCOUNT") return { ok: false, error: "That account is not yours." };
    if (message.startsWith("QUOTE:")) return { ok: false, error: message.slice(6) };
    if (message.startsWith("MARKS:")) return { ok: false, error: message.slice(6) };
    if (message.startsWith("DEMO:")) return { ok: false, error: message.slice(5) };
    return { ok: false, error: "The withdrawal could not be submitted. Nothing was debited." };
  }
}
