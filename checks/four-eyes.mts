import assert from "node:assert/strict";

/**
 * The four-eyes control, isolated from the database.
 * Mirrors decideWithdrawal() in lib/admin/actions.ts.
 */
const THRESHOLD = 1_000_000n; // 10,000.00 USD

type W = { amountMinor: bigint; approvedByUserId: string | null };
type Outcome = "first_approval" | "released" | "refused_same_person" | "refused_no_permission";

function approve(w: W, actor: string, canSecond: boolean): Outcome {
  const needsSecond = w.amountMinor >= THRESHOLD;
  if (needsSecond && !w.approvedByUserId) return "first_approval";
  if (needsSecond) {
    if (w.approvedByUserId === actor) return "refused_same_person";
    if (!canSecond) return "refused_no_permission";
    return "released";
  }
  return "released";
}

// Under the threshold: one approval releases it.
assert.equal(approve({ amountMinor: 45_000n, approvedByUserId: null }, "dana", true), "released");

// At or above: the first approval does NOT release.
assert.equal(approve({ amountMinor: THRESHOLD, approvedByUserId: null }, "dana", true), "first_approval");
assert.equal(approve({ amountMinor: 2_500_000n, approvedByUserId: null }, "dana", true), "first_approval");

// THE control: the same person cannot give both approvals.
assert.equal(
  approve({ amountMinor: 2_500_000n, approvedByUserId: "dana" }, "dana", true),
  "refused_same_person",
  "the first approver was allowed to give the second",
);

// A different person with the permission releases it.
assert.equal(approve({ amountMinor: 2_500_000n, approvedByUserId: "dana" }, "ravi", true), "released");

// A different person WITHOUT the second-approval permission does not.
assert.equal(approve({ amountMinor: 2_500_000n, approvedByUserId: "dana" }, "iris", false), "refused_no_permission");

// Boundary: one minor unit below the threshold needs only one approval.
assert.equal(approve({ amountMinor: THRESHOLD - 1n, approvedByUserId: null }, "dana", true), "released");

console.log("ok - four-eyes: same approver refused, different approver releases, threshold exact");
