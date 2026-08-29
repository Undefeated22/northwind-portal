import { FOUR_EYES_THRESHOLD_MINOR } from "./permissions";

/**
 * The four-eyes control, as a decision rather than a code path.
 *
 * This used to live inline in decideWithdrawal's transaction body, and
 * checks/four-eyes.mts "mirrored" it with a hand-retyped copy. Mutation testing
 * showed what that was worth: deleting the same-person guard, flipping the
 * threshold comparison, raising the threshold a hundredfold and removing the
 * second-approver permission check ALL left the check printing ok, because it
 * was asserting against its own copy and never loaded this file.
 *
 * Extracted so the check can import the real thing — the same split
 * lib/trading/margin.ts already uses, which is why checks/order.mts bites.
 * The persistence stays in the action; only the decision lives here.
 */

export type FourEyesOutcome =
  /** At or above the threshold and unapproved: record the first approval and stop. */
  | "first_approval"
  /** Release the payout. */
  | "released"
  /** The same person cannot give both approvals. */
  | "refused_same_person"
  /** A second approval needs its own permission. */
  | "refused_no_permission";

export function fourEyesDecision(input: {
  amountMinor: bigint;
  /** Who gave the first approval, if anyone. */
  approvedByUserId: string | null;
  /** The staff member acting now. */
  actorId: string;
  /** Whether the actor holds withdrawals.second_approve. */
  canSecondApprove: boolean;
}): FourEyesOutcome {
  // At the threshold exactly, a second approver IS required. A payout of
  // precisely 10,000.00 is the case someone structures a transfer to hit.
  const needsSecond = input.amountMinor >= FOUR_EYES_THRESHOLD_MINOR;
  if (!needsSecond) return "released";
  if (!input.approvedByUserId) return "first_approval";
  if (input.approvedByUserId === input.actorId) return "refused_same_person";
  if (!input.canSecondApprove) return "refused_no_permission";
  return "released";
}
