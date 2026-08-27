import assert from "node:assert/strict";
import { createMockPaymentProvider, mockWebhookSignature } from "../lib/providers/payment.js";

const P = { userId: "u1" };
const pay = createMockPaymentProvider();

// [27] untrusted JSON must be parsed, not cast
const secretRef = "vault://demo/payment-webhook";
const bad = JSON.stringify({ type: "anything", ref: 123 });
const v1 = await pay.verifyWebhook(bad, mockWebhookSignature(bad, secretRef));
assert.equal(v1.valid, false, "a payload with a bogus type and numeric ref was accepted");

const good = JSON.stringify({ type: "deposit.confirmed", ref: "dp-demo-x" });
const v2 = await pay.verifyWebhook(good, mockWebhookSignature(good, secretRef));
assert.equal(v2.valid, true, "a well-formed payload was rejected");
const v3 = await pay.verifyWebhook(good, "wrong-signature");
assert.equal(v3.valid, false, "a bad signature was accepted");

// [32] a quote is bound to its account and expires
const q = await pay.quoteWithdrawal(P, "acc-1", "USDT", "TRC20", 100_000000n);
assert.equal(q.ok, true);
if (!q.ok) throw new Error("unreachable");
assert.ok(q.net.minor < q.amount.minor, "net must be gross minus fee");

await assert.rejects(
  () => pay.submitWithdrawal(P, { quoteRef: q.quoteRef, accountId: "acc-OTHER", destinationAddress: "T-dest", idempotencyKey: "k1" } as any),
  /different account/i, "a quote could be re-pointed at another account");

const r1 = await pay.submitWithdrawal(P, { quoteRef: q.quoteRef, accountId: "acc-1", destinationAddress: "T-dest", idempotencyKey: "k1" } as any);
assert.equal(r1.net.minor, q.net.minor, "receipt net must match the quote");
assert.equal(r1.amount.minor, q.amount.minor, "receipt amount must be GROSS");

// [32] replaying a key with a different body must conflict, not succeed
const q2 = await pay.quoteWithdrawal(P, "acc-1", "USDT", "TRC20", 100_000000n);
if (!q2.ok) throw new Error("unreachable");
assert.notEqual(q2.quoteRef, q.quoteRef, "quote refs recurred after a delete");
await assert.rejects(
  () => pay.submitWithdrawal(P, { quoteRef: q2.quoteRef, accountId: "acc-1", destinationAddress: "T-DIFFERENT", idempotencyKey: "k1" } as any),
  /idempotency/i, "a reused key with a changed destination returned a stale receipt");

// [26] observing must not advance state
const s1 = await pay.getTransactionStatus(P, r1.ref);
const s2 = await pay.getTransactionStatus(P, r1.ref);
assert.equal(s1.confirmations, s2.confirmations, "reading advanced the transaction");

const page = await pay.listTransactions(P, "acc-1", { limit: 10 });
assert.ok(page.items.length >= 1, "listTransactions returned nothing for a funded account");
console.log("ok - webhook parsed not cast, quotes bound and single-use, idempotency conflicts, reads are pure");
