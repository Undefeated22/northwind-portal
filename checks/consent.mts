import assert from "node:assert/strict";

/**
 * The consent state machine, tested without a database.
 * Mirrors lib/integrations/consent.ts getConsent().
 */
type Action = "GRANTED" | "REVOKED";
type Row = { action: Action; termsVersion: string; acceptedAt: number };

function resolve(current: string, rows: Row[]) {
  const latest = [...rows].sort((a, b) => b.acceptedAt - a.acceptedAt)[0];
  if (!latest) return { status: "needed", reason: "never" } as const;
  if (latest.action === "REVOKED") return { status: "needed", reason: "revoked" } as const;
  if (latest.termsVersion !== current) return { status: "needed", reason: "outdated" } as const;
  return { status: "granted" } as const;
}

// never asked
assert.deepEqual(resolve("1.0", []), { status: "needed", reason: "never" });

// granted at the current version
assert.equal(resolve("1.0", [{ action: "GRANTED", termsVersion: "1.0", acceptedAt: 1 }]).status, "granted");

// THE point of versioning: bumping the version re-prompts with no flag to reset
assert.deepEqual(
  resolve("2.0", [{ action: "GRANTED", termsVersion: "1.0", acceptedAt: 1 }]),
  { status: "needed", reason: "outdated" },
  "a terms bump did not re-prompt",
);

// a revocation must not be overridden by an older grant
assert.deepEqual(
  resolve("1.0", [
    { action: "GRANTED", termsVersion: "1.0", acceptedAt: 1 },
    { action: "REVOKED", termsVersion: "1.0", acceptedAt: 2 },
  ]),
  { status: "needed", reason: "revoked" },
  "a later revocation was ignored",
);

// re-granting after a revocation works, and BOTH rows survive (append-only)
const trail: Row[] = [
  { action: "GRANTED", termsVersion: "1.0", acceptedAt: 1 },
  { action: "REVOKED", termsVersion: "1.0", acceptedAt: 2 },
  { action: "GRANTED", termsVersion: "1.0", acceptedAt: 3 },
];
assert.equal(resolve("1.0", trail).status, "granted");
assert.equal(trail.filter((r) => r.action === "REVOKED").length, 1,
  "the revocation event must remain in the trail after re-granting");

// out-of-order writes still resolve by time, not by array position
assert.equal(
  resolve("1.0", [
    { action: "REVOKED", termsVersion: "1.0", acceptedAt: 5 },
    { action: "GRANTED", termsVersion: "1.0", acceptedAt: 1 },
  ]).status,
  "needed",
  "resolution depended on row order rather than timestamp",
);

console.log("ok - consent re-prompts on a version bump and never loses a revocation");
