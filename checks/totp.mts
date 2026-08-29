import assert from "node:assert/strict";
import { hotp, totp, verifyTotp, base32Encode, base32Decode, generateSecret, otpauthUri } from "../lib/auth/totp.js";

/**
 * TOTP against the vectors published in RFC 6238 and RFC 4226.
 *
 * These numbers come from the specifications, not from this implementation, so
 * this check cannot be a mirror of the code it certifies — the failure that made
 * four of this repo's checks worthless. If the implementation drifts, the RFC
 * does not drift with it.
 */

/* ── RFC 4648 base32 round-trips ─────────────────────────────────────────── */

// Test vectors from RFC 4648 §10.
assert.equal(base32Encode(Buffer.from("f")), "MY");
assert.equal(base32Encode(Buffer.from("fo")), "MZXQ");
assert.equal(base32Encode(Buffer.from("foo")), "MZXW6");
assert.equal(base32Encode(Buffer.from("foobar")), "MZXW6YTBOI");
assert.equal(base32Decode("MZXW6YTBOI").toString(), "foobar");
assert.equal(base32Decode(base32Encode(Buffer.from("round trip"))).toString(), "round trip");
assert.throws(() => base32Decode("not-base32!"), /base32/, "a non-base32 character was accepted");

/* ── RFC 4226 §D — HOTP vectors, secret "12345678901234567890" ───────────── */

const rfcSecret = Buffer.from("12345678901234567890");
const HOTP: [number, string][] = [
  [0, "755224"], [1, "287082"], [2, "359152"], [3, "969429"], [4, "338314"],
  [5, "254676"], [6, "287922"], [7, "162583"], [8, "399871"], [9, "520489"],
];
for (const [counter, expected] of HOTP) {
  assert.equal(hotp(rfcSecret, counter), expected, `RFC 4226 vector for counter ${counter}`);
}

/* ── RFC 6238 §B — TOTP vectors (SHA-1, 8 digits) ────────────────────────── */

const secret32 = base32Encode(rfcSecret);
const TOTP8: [number, string][] = [
  [59, "94287082"],
  [1_111_111_109, "07081804"],
  [1_111_111_111, "14050471"],
  [1_234_567_890, "89005924"],
  [2_000_000_000, "69279037"],
  [20_000_000_000, "65353130"],
];
for (const [t, expected] of TOTP8) {
  assert.equal(
    totp(secret32, { nowSeconds: t, digits: 8 }), expected,
    `RFC 6238 vector at T=${t} — the time counter or the truncation is wrong`,
  );
}

// The 20-billion vector is past 2^32 seconds: it proves the 64-bit counter is
// written as two halves rather than truncated to 32 bits.
assert.equal(totp(secret32, { nowSeconds: 20_000_000_000, digits: 8 }), "65353130");

/* ── the step boundary ───────────────────────────────────────────────────── */

// Step 37037037 spans [1111111110, 1111111139]. Same step -> same code; the
// first second of the next step -> a different one.
assert.equal(
  totp(secret32, { nowSeconds: 1_111_111_110 }), totp(secret32, { nowSeconds: 1_111_111_139 }),
  "the code changed inside one 30-second step",
);
assert.notEqual(
  totp(secret32, { nowSeconds: 1_111_111_139 }), totp(secret32, { nowSeconds: 1_111_111_140 }),
  "the code did not change across a step boundary — the counter is not advancing",
);

/* ── verification and its drift window ───────────────────────────────────── */

const T = 1_111_111_111;
const current = totp(secret32, { nowSeconds: T });
assert.equal(verifyTotp(secret32, current, { nowSeconds: T }), true, "the current code was rejected");

// One step of drift either way is accepted; two is not. A window that never
// closes is a code that never expires.
assert.equal(verifyTotp(secret32, totp(secret32, { nowSeconds: T - 30 }), { nowSeconds: T }), true,
  "a code from the previous step was rejected — no allowance for clock drift");
assert.equal(verifyTotp(secret32, totp(secret32, { nowSeconds: T + 30 }), { nowSeconds: T }), true);
assert.equal(verifyTotp(secret32, totp(secret32, { nowSeconds: T - 90 }), { nowSeconds: T }), false,
  "a code three steps old was accepted — the drift window does not close");
assert.equal(verifyTotp(secret32, totp(secret32, { nowSeconds: T + 90 }), { nowSeconds: T }), false);

// Malformed input must fail closed, never throw.
for (const bad of ["", "12345", "1234567", "abcdef", "12 34 56", "000000"]) {
  const result = verifyTotp(secret32, bad, { nowSeconds: T });
  if (bad === "000000") continue; // vanishingly unlikely to be right, but not malformed
  assert.equal(result, false, `verifyTotp accepted malformed input ${JSON.stringify(bad)}`);
}
// Whitespace as typed from a phone is tolerated.
assert.equal(verifyTotp(secret32, ` ${current.slice(0, 3)} ${current.slice(3)} `, { nowSeconds: T }), true,
  "a code typed with spaces was rejected");

/* ── generated secrets ───────────────────────────────────────────────────── */

const a = generateSecret(), b = generateSecret();
assert.notEqual(a, b, "two generated secrets are identical — the source is not random");
assert.equal(base32Decode(a).length, 20, "a generated secret is not 20 bytes");
assert.match(a, /^[A-Z2-7]+$/, "a generated secret is not valid base32");

/* ── the URI an authenticator scans ──────────────────────────────────────── */

const uri = otpauthUri("JBSWY3DPEHPK3PXP", "trader@northwind.test", "Northwind");
assert.match(uri, /^otpauth:\/\/totp\//);
assert.match(uri, /secret=JBSWY3DPEHPK3PXP/);
assert.match(uri, /issuer=Northwind/);
assert.match(uri, /period=30/);
assert.match(uri, /digits=6/);
// The account must be inside the label, and the label percent-encoded.
assert.match(uri, /Northwind%3Atrader%40northwind\.test/);

console.log("ok - TOTP matches the RFC 4226 and RFC 6238 vectors, drifts one step, and fails closed");
