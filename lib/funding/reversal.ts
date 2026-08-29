/**
 * The compensating legs for a withdrawal that will not happen.
 *
 * submitWithdrawal debits the ledger the moment a request is RAISED, so by the
 * time anyone rejects it the money has already left the derived balance. These
 * legs put it back.
 *
 * Extracted because checks/withdrawal-reversal.mts could only match the reject
 * path as source text, and a regex cannot see an account, a sign or a magnitude.
 * Mutation testing proved it: crediting the reversal to a DIFFERENT account, and
 * returning only half the payout, both passed a check whose own message promised
 * the client got their money back.
 */

export type ReversalLeg = {
  accountId: string;
  amountMinor: bigint;
  currency: string;
  scale: number;
  kind: "WITHDRAWAL" | "FEE";
  transactionId: string;
  memo: string;
};

export type WithdrawalToReverse = {
  accountId: string;
  amountMinor: bigint;
  feeMinor: bigint;
  currency: string;
  scale: number;
  transactionId: string;
};

/**
 * Positive legs mirroring the debits taken at submit.
 *
 * They reuse the ORIGINAL kinds so every aggregate built on them — lifetime
 * withdrawal totals, the withdrawals-per-day metric — nets to zero for a payout
 * that never left. They are new rows, never edits: the ledger is append-only and
 * the original debit stays on the statement beside its reversal.
 *
 * No fee leg when no fee was charged: reversing a fee that was never taken
 * credits the client money they never paid.
 */
export function reversalLegs(w: WithdrawalToReverse, reason: string): ReversalLeg[] {
  const legs: ReversalLeg[] = [
    {
      accountId: w.accountId,
      amountMinor: w.amountMinor,
      currency: w.currency,
      scale: w.scale,
      kind: "WITHDRAWAL",
      transactionId: w.transactionId,
      memo: `Reversal — withdrawal rejected: ${reason}`,
    },
  ];
  if (w.feeMinor > 0n) {
    legs.push({
      accountId: w.accountId,
      amountMinor: w.feeMinor,
      currency: w.currency,
      scale: w.scale,
      kind: "FEE",
      transactionId: w.transactionId,
      memo: "Reversal — withdrawal rejected, fee returned",
    });
  }
  return legs;
}

/** What the submit-time debit took. The reversal must mirror it exactly. */
export const debitedMinor = (w: { amountMinor: bigint; feeMinor: bigint }): bigint =>
  w.amountMinor + w.feeMinor;
