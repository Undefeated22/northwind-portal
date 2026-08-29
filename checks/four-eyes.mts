import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fourEyesDecision } from "../lib/admin/four-eyes.js";
import { FOUR_EYES_THRESHOLD_MINOR as THRESHOLD } from "../lib/admin/permissions.js";

/**
 * The four-eyes control, exercised against the production decision.
 *
 * The previous version of this file declared its own `approve()` and its own
 * `THRESHOLD = 1_000_000n`, then asserted against those. Mutation testing put
 * four real defects into lib/admin/actions.ts and lib/admin/permissions.ts —
 * deleting the same-person guard, flipping >= to >, raising the threshold a
 * hundredfold, dropping the second-approver permission check — and this check
 * caught NONE of them, because it never loaded either file.
 *
 * It now imports the decision and the constant. Every one of those mutations
 * fails it.
 */

const dana = "staff-dana", ravi = "staff-ravi";

// The threshold is the real one, not a literal retyped here.
assert.equal(THRESHOLD, 1_000_000n, "the four-eyes threshold is no longer 10,000.00 USD");

/* ── below the threshold: one approval releases ──────────────────────────── */

assert.equal(
  fourEyesDecision({ amountMinor: 45_000n, approvedByUserId: null, actorId: dana, canSecondApprove: true }),
  "released",
  "a small payout was held for a second approver",
);
// One cent below is still one pair of eyes.
assert.equal(
  fourEyesDecision({ amountMinor: THRESHOLD - 1n, approvedByUserId: null, actorId: dana, canSecondApprove: false }),
  "released",
);

/* ── the boundary is inclusive ───────────────────────────────────────────── */

// Exactly at the threshold, a second approver IS required. This is the amount
// someone structures a payout to hit, and `>` instead of `>=` would release it.
assert.equal(
  fourEyesDecision({ amountMinor: THRESHOLD, approvedByUserId: null, actorId: dana, canSecondApprove: true }),
  "first_approval",
  "a payout of exactly the threshold released on one approval — the comparison is > rather than >=",
);

/* ── two DIFFERENT people ────────────────────────────────────────────────── */

assert.equal(
  fourEyesDecision({ amountMinor: 2_500_000n, approvedByUserId: null, actorId: dana, canSecondApprove: true }),
  "first_approval",
);
assert.equal(
  fourEyesDecision({ amountMinor: 2_500_000n, approvedByUserId: dana, actorId: dana, canSecondApprove: true }),
  "refused_same_person",
  "the first approver was allowed to give the second approval",
);
assert.equal(
  fourEyesDecision({ amountMinor: 2_500_000n, approvedByUserId: dana, actorId: ravi, canSecondApprove: true }),
  "released",
  "a different, permitted approver could not release the payout",
);

/* ── the second approval needs its own permission ────────────────────────── */

assert.equal(
  fourEyesDecision({ amountMinor: 2_500_000n, approvedByUserId: dana, actorId: ravi, canSecondApprove: false }),
  "refused_no_permission",
  "a staff member without withdrawals.second_approve released a payout",
);
// Same person AND no permission: identity is refused first, so the message
// names the real reason rather than a permission they also lack.
assert.equal(
  fourEyesDecision({ amountMinor: 2_500_000n, approvedByUserId: dana, actorId: dana, canSecondApprove: false }),
  "refused_same_person",
);

/* ── the action must route through the decision ──────────────────────────── */

// A pure decision nothing calls is decoration. These pin the wiring, which the
// decision itself cannot.
const actions = readFileSync(new URL("../lib/admin/actions.ts", import.meta.url), "utf8");
// Must bind the RESULT, not merely mention the function. `void fourEyesDecision({…})`
// beside a hardcoded outcome would satisfy a looser match, and did.
assert.ok(
  /const decision = fourEyesDecision\(\{/.test(actions),
  "decideWithdrawal no longer binds fourEyesDecision's result — the control has been bypassed or reimplemented inline",
);
assert.ok(
  /decision === "first_approval"/.test(actions),
  "decideWithdrawal no longer branches on the decision it computed",
);
assert.ok(
  /refused_same_person/.test(actions) && /refused_no_permission/.test(actions),
  "decideWithdrawal ignores a refusal outcome, so a refused approval would fall through to a release",
);

console.log("ok - four-eyes: threshold inclusive, same approver refused, second approval permissioned");
