/**
 * The rules a transfer must satisfy, as decisions rather than a code path.
 *
 * checks/transfer.mts used to declare its own `legsFor`, `sameAccount` and
 * `freeMargin` and assert against those. Mutation testing inverted the credit
 * leg's sign — destroying money on every transfer — replaced the free-margin
 * ceiling with raw balance, neutralised the demo boundary and orphaned the
 * credit leg from its transaction. The check caught NONE of them: it never
 * loaded the module it claimed to mirror.
 *
 * Same split as lib/trading/margin.ts. The action persists; this decides.
 */

export type TransferRefusal =
  | "SAME_ACCOUNT"
  | "AMOUNT"
  | "DEMO"
  | "CURRENCY"
  | "FUNDS";

export type TransferCheck = { ok: true } | { ok: false; reason: TransferRefusal };

/** Equity minus what open positions are holding. Never the raw balance. */
export const freeMarginMinor = (balanceMinor: bigint, floatingMinor: bigint, usedMarginMinor: bigint): bigint =>
  balanceMinor + floatingMinor - usedMarginMinor;

export function checkTransfer(input: {
  fromAccountId: string;
  toAccountId: string;
  fromKind: string;
  toKind: string;
  fromCurrency: string;
  toCurrency: string;
  amountMinor: bigint;
  freeMarginMinor: bigint;
}): TransferCheck {
  if (input.fromAccountId === input.toAccountId) return { ok: false, reason: "SAME_ACCOUNT" };
  if (input.amountMinor <= 0n) return { ok: false, reason: "AMOUNT" };
  // Both directions: demo capital must not fund a live account, and real money
  // must not vanish into a sandbox.
  if (input.fromKind === "DEMO" || input.toKind === "DEMO") return { ok: false, reason: "DEMO" };
  // No FX table, so no invented rate.
  if (input.fromCurrency !== input.toCurrency) return { ok: false, reason: "CURRENCY" };
  // The ceiling is free margin, not balance: margin behind an open position is
  // not the client's to move.
  if (input.amountMinor > input.freeMarginMinor) return { ok: false, reason: "FUNDS" };
  return { ok: true };
}

export type TransferLeg = {
  accountId: string;
  amountMinor: bigint;
  currency: string;
  scale: number;
  kind: "TRANSFER_OUT" | "TRANSFER_IN";
  transactionId: string;
};

export type TransferSide = { id: string; currency: string; scale: number };

/**
 * The two legs of one movement. They must sum to zero and share a transaction.
 *
 * Each leg carries ITS OWN account's currency and scale. LedgerEntry's foreign
 * key is the composite (accountId, currency, scale), so stamping the sender's
 * scale onto the credit leg leaves it pointing at no parent row: the insert
 * fails, the transaction rolls back, and the client is told the transfer "could
 * not be completed" with no reason. `scale` is an independent column, so two USD
 * accounts can legitimately differ on it.
 */
export function transferLegs(
  from: TransferSide,
  to: TransferSide,
  amountMinor: bigint,
  transactionId: string,
): [TransferLeg, TransferLeg] {
  return [
    { accountId: from.id, amountMinor: -amountMinor, currency: from.currency, scale: from.scale, kind: "TRANSFER_OUT", transactionId },
    { accountId: to.id, amountMinor, currency: to.currency, scale: to.scale, kind: "TRANSFER_IN", transactionId },
  ];
}
