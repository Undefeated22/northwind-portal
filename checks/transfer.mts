import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkTransfer, transferLegs, freeMarginMinor } from "../lib/funding/transfer.js";

/**
 * Internal transfers, exercised against the production rules.
 *
 * The previous version declared its own legsFor/sameAccount/freeMargin and
 * asserted against those. Mutation testing put four real defects into
 * transfer-actions.ts — inverting the credit leg so BOTH legs debited and money
 * was destroyed on every transfer, swapping the free-margin ceiling for raw
 * balance, neutralising the demo boundary, and orphaning the credit leg from its
 * transaction — and this check caught NONE of them. Its only import was
 * node:assert; deleting the module it "mirrored" would not have failed it.
 */

const A = "acct-core", B = "acct-swing";
const base = {
  fromAccountId: A, toAccountId: B,
  fromKind: "LIVE", toKind: "LIVE",
  fromCurrency: "USD", toCurrency: "USD",
  amountMinor: 50_000n,
  freeMarginMinor: 100_000n,
};

/* ── double entry ────────────────────────────────────────────────────────── */

const legs = transferLegs(
  { id: A, currency: "USD", scale: 2 },
  { id: B, currency: "USD", scale: 2 },
  50_000n,
  "txn-1",
);
assert.equal(legs.length, 2, "a transfer must have exactly two legs");
assert.equal(
  legs.reduce((n, l) => n + l.amountMinor, 0n), 0n,
  "the legs do not sum to zero — this transfer creates or destroys money",
);
// Direction, not just magnitude: both legs negative also sums wrong, but both
// positive would too if only |sum| were checked.
assert.equal(legs[0].amountMinor, -50_000n, "the source leg is not a debit");
assert.equal(legs[1].amountMinor, 50_000n, "the destination leg is not a credit");
assert.equal(legs[0].accountId, A);
assert.equal(legs[1].accountId, B);
assert.equal(legs[0].kind, "TRANSFER_OUT");
assert.equal(legs[1].kind, "TRANSFER_IN");
assert.equal(
  legs[0].transactionId, legs[1].transactionId,
  "the legs do not share a transaction — the pair can never be reconciled",
);
assert.ok(legs[0].transactionId, "the legs carry no transaction id");

// Each leg must carry ITS OWN account's currency and scale: LedgerEntry's FK is
// the composite (accountId, currency, scale), so the sender's scale on the
// credit leg points at no parent row and the whole transfer rolls back.
const crossScale = transferLegs(
  { id: A, currency: "USD", scale: 2 },
  { id: B, currency: "USD", scale: 4 },
  50_000n,
  "txn-2",
);
assert.equal(crossScale[0].scale, 2, "the debit leg lost the sender's scale");
assert.equal(crossScale[1].scale, 4, "the credit leg carries the SENDER's scale — its composite FK matches no account");
assert.equal(crossScale[0].currency, "USD");
assert.equal(crossScale[1].currency, "USD");

/* ── free margin is the ceiling, not balance ─────────────────────────────── */

// 1,000 balance, 400 held as margin behind an open position -> 600 movable.
assert.equal(freeMarginMinor(100_000n, 0n, 40_000n), 60_000n);
// Floating P&L counts too, in both directions.
assert.equal(freeMarginMinor(100_000n, -20_000n, 40_000n), 40_000n);
assert.equal(freeMarginMinor(100_000n, 20_000n, 40_000n), 80_000n);

assert.equal(checkTransfer({ ...base, amountMinor: 100_000n }).ok, true, "moving exactly free margin was refused");
assert.deepEqual(
  checkTransfer({ ...base, amountMinor: 100_001n }),
  { ok: false, reason: "FUNDS" },
  "a transfer above free margin was allowed",
);
// The ceiling must not be the raw balance: margin behind a position is not movable.
assert.deepEqual(
  checkTransfer({ ...base, amountMinor: 90_000n, freeMarginMinor: 60_000n }),
  { ok: false, reason: "FUNDS" },
  "the ceiling is the balance rather than free margin — margin behind a position became movable",
);

/* ── the boundaries ──────────────────────────────────────────────────────── */

assert.deepEqual(checkTransfer({ ...base, toAccountId: A }), { ok: false, reason: "SAME_ACCOUNT" });
assert.deepEqual(checkTransfer({ ...base, amountMinor: 0n }), { ok: false, reason: "AMOUNT" });
assert.deepEqual(checkTransfer({ ...base, amountMinor: -5n }), { ok: false, reason: "AMOUNT" },
  "a negative transfer was accepted — it would credit the source account");

// Demo capital must not cross into a live account, or real money into a sandbox.
assert.deepEqual(checkTransfer({ ...base, fromKind: "DEMO" }), { ok: false, reason: "DEMO" },
  "simulated capital could be moved into a live account");
assert.deepEqual(checkTransfer({ ...base, toKind: "DEMO" }), { ok: false, reason: "DEMO" },
  "real money could be moved into a demo account, destroying it");

// No FX table exists, so a cross-currency transfer must be refused, not rated.
assert.deepEqual(checkTransfer({ ...base, toCurrency: "EUR" }), { ok: false, reason: "CURRENCY" });

/* ── the action must route through these ─────────────────────────────────── */

const act = readFileSync(new URL("../lib/funding/transfer-actions.ts", import.meta.url), "utf8");
assert.ok(/const verdict = checkTransfer\(\{/.test(act),
  "submitTransfer no longer binds checkTransfer's verdict — the rules have been bypassed or reinlined");
assert.ok(/if \(!verdict\.ok\)/.test(act),
  "submitTransfer computes a verdict it does not act on");
assert.ok(/transferLegs\(/.test(act),
  "submitTransfer builds its ledger legs by hand again rather than from transferLegs");

console.log("ok - transfer: legs sum to zero and share a transaction, free margin is the ceiling, demo is refused both ways");
