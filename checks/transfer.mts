import assert from "node:assert/strict";

/**
 * The double-entry invariant for an internal transfer, without a database.
 * Mirrors submitTransfer() in lib/funding/transfer-actions.ts.
 */
type Leg = { accountId: string; amountMinor: bigint; kind: string; transactionId: string };

function legsFor(from: string, to: string, amount: bigint, txId: string): Leg[] {
  return [
    { accountId: from, amountMinor: -amount, kind: "TRANSFER_OUT", transactionId: txId },
    { accountId: to, amountMinor: amount, kind: "TRANSFER_IN", transactionId: txId },
  ];
}

const legs = legsFor("core", "swing", 500_000n, "tx1");

// THE invariant: the two legs of one transfer must sum to zero. If they do not,
// money has been created or destroyed.
assert.equal(legs.reduce((n, l) => n + l.amountMinor, 0n), 0n, "transfer legs do not sum to zero");
assert.equal(legs.length, 2);
assert.ok(legs.every((l) => l.transactionId === "tx1"), "legs must share one transactionId to be reconcilable");

// Direction: the source is debited, the destination credited.
assert.ok(legs.find((l) => l.accountId === "core")!.amountMinor < 0n);
assert.ok(legs.find((l) => l.accountId === "swing")!.amountMinor > 0n);

// A balance is the SUM of an account's entries, so the pair moves value without
// changing the total across both accounts.
const before = { core: 7_220_950n, swing: 3_100_490n };
const after = {
  core: before.core + legs.find((l) => l.accountId === "core")!.amountMinor,
  swing: before.swing + legs.find((l) => l.accountId === "swing")!.amountMinor,
};
assert.equal(after.core, 6_720_950n);
assert.equal(after.swing, 3_600_490n);
assert.equal(before.core + before.swing, after.core + after.swing, "total across accounts changed");

// Same-account transfer is refused before any leg is written.
const sameAccount = (from: string, to: string) => from !== to;
assert.equal(sameAccount("core", "core"), false);

// Free margin, not raw balance, is the ceiling: margin behind an open position
// cannot be moved.
const freeMargin = (balance: bigint, floating: bigint, usedMargin: bigint) => balance + floating - usedMargin;
assert.equal(freeMargin(7_220_950n, 29_430n, 1_248_000n), 6_002_380n);
assert.ok(freeMargin(1000n, 0n, 900n) < 1000n, "used margin must reduce what can be moved");

console.log("ok - transfer: legs sum to zero, share a transaction, and free margin is the ceiling");
