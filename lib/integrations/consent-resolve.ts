/**
 * Consent resolution, as a decision.
 *
 * checks/consent.mts used to declare its own copy of these three ifs. Mutation
 * testing inverted the version comparison, deleted the revocation branch
 * entirely — handing a revoked user a granted state, so ProviderFrame would
 * mount the vendor tool — reversed the "latest row wins" ordering and dropped
 * the per-user scoping. The check caught NONE of them: it never imported the
 * module it said it mirrored.
 *
 * Extracted so the check exercises the real branches. The database query stays
 * in consent.ts; only the decision it makes about the row lives here.
 */

export type ConsentDecision =
  | { status: "needed"; reason: "never" }
  | { status: "needed"; reason: "revoked"; previousVersion: string }
  | { status: "needed"; reason: "outdated"; previousVersion: string }
  | { status: "granted"; version: string; acceptedAt: Date };

/** The latest consent row for one user and one integration, or null if none. */
export type LatestConsent = {
  action: "GRANTED" | "REVOKED";
  termsVersion: string;
  acceptedAt: Date;
} | null;

export function resolveConsent(currentTermsVersion: string, latest: LatestConsent): ConsentDecision {
  if (!latest) return { status: "needed", reason: "never" };
  // A revocation outranks any grant beneath it. Checking the version first
  // would let a revoked user through whenever their version happened to match.
  if (latest.action === "REVOKED") {
    return { status: "needed", reason: "revoked", previousVersion: latest.termsVersion };
  }
  if (latest.termsVersion !== currentTermsVersion) {
    return { status: "needed", reason: "outdated", previousVersion: latest.termsVersion };
  }
  return { status: "granted", version: latest.termsVersion, acceptedAt: latest.acceptedAt };
}
