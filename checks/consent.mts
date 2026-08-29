import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveConsent } from "../lib/integrations/consent-resolve.js";

/**
 * Third-party consent, exercised against the production decision.
 *
 * The previous version declared its own resolve() and asserted against that.
 * Mutation testing inverted the version comparison, DELETED the revocation
 * branch — which hands a revoked user a granted state, so ProviderFrame mounts
 * the vendor tool and their data starts flowing again — reversed the row
 * ordering and dropped the per-user scoping. It caught none of them.
 *
 * The three branches now come from the real module. The ordering and scoping
 * live in the Prisma query, which no pure function can reach, so those are
 * pinned by reading the source — and the printed line no longer claims more
 * than is verified.
 */

const at = new Date("2026-08-01T10:00:00.000Z");

/* ── never consented ─────────────────────────────────────────────────────── */

assert.deepEqual(resolveConsent("2026.05", null), { status: "needed", reason: "never" });

/* ── a live grant on the current version ─────────────────────────────────── */

assert.deepEqual(
  resolveConsent("2026.05", { action: "GRANTED", termsVersion: "2026.05", acceptedAt: at }),
  { status: "granted", version: "2026.05", acceptedAt: at },
);

/* ── a version bump re-prompts ───────────────────────────────────────────── */

const outdated = resolveConsent("2026.09", { action: "GRANTED", termsVersion: "2026.05", acceptedAt: at });
assert.deepEqual(
  outdated,
  { status: "needed", reason: "outdated", previousVersion: "2026.05" },
  "a bumped terms version did not re-prompt with the version they previously accepted",
);

/* ── a revocation outranks everything ────────────────────────────────────── */

// Even when the revoked row's version matches the current one — the case an
// order-dependent implementation gets wrong.
const revoked = resolveConsent("2026.05", { action: "REVOKED", termsVersion: "2026.05", acceptedAt: at });
assert.deepEqual(
  revoked,
  { status: "needed", reason: "revoked", previousVersion: "2026.05" },
  "a revoked consent did not resolve as revoked — the vendor tool would load, or the dialog explains itself wrongly",
);

/* ── the query keeps its ordering and its scope ──────────────────────────── */

// "Latest row wins" and "this user only" live in the Prisma call, which the pure
// function cannot see. Pinned as source text rather than left uncovered.
const src = readFileSync(new URL("../lib/integrations/consent.ts", import.meta.url), "utf8");
const getConsent = src.slice(src.indexOf("export const getConsent"), src.indexOf("export const listConsents"));

// Must be in the WHERE, not merely somewhere in the function — the destructure
// `const { userId } = await requireSession()` satisfies a whole-body match even
// when the query itself has stopped filtering on it. That mutation escaped.
const consentWhere = (fn: string) => {
  const i = fn.indexOf("where:");
  assert.notEqual(i, -1, "no where clause found — this check has drifted from the code");
  return fn.slice(i, fn.indexOf("}", i) + 1);
};
assert.ok(
  /\buserId\b/.test(consentWhere(getConsent)),
  "getConsent's where clause has no userId — it reads whichever user consented most recently",
);
assert.ok(
  /acceptedAt:\s*"desc"/.test(getConsent),
  'getConsent no longer orders by acceptedAt "desc" — an older grant could outrank a newer revocation',
);
assert.ok(
  /resolveConsent\(/.test(getConsent),
  "getConsent no longer calls resolveConsent — the branches have been reinlined and this check is blind again",
);

const listConsents = src.slice(src.indexOf("export const listConsents"));
assert.ok(
  /\buserId\b/.test(consentWhere(listConsents)),
  "listConsents' where clause has no userId — the security centre would list another user's trail",
);
assert.ok(/acceptedAt:\s*"desc"/.test(listConsents), "the security-centre trail is no longer newest-first");

console.log("ok - consent: revocation outranks a grant, a version bump re-prompts, and the query stays scoped and ordered");
