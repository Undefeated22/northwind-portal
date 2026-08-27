import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../lib/auth/password.js";

const stored = await hashPassword("correct horse battery staple");

// round-trip
assert.equal(await verifyPassword("correct horse battery staple", stored), true, "correct password rejected");
assert.equal(await verifyPassword("Correct horse battery staple", stored), false, "case-insensitive match");
assert.equal(await verifyPassword("", stored), false, "empty password accepted");

// the stored value must never contain the password, and must be self-describing
assert.ok(!stored.includes("correct"), "the hash leaks the password");
assert.match(stored, /^scrypt\$\d+\$\d+\$\d+\$[\w-]+\$[\w-]+$/, `unexpected hash format: ${stored.slice(0, 24)}…`);

// same password, different salt -> different hash
const again = await hashPassword("correct horse battery staple");
assert.notEqual(again, stored, "two hashes of the same password are identical - salt is not random");

// a missing or corrupt stored value must be false, never a throw
assert.equal(await verifyPassword("anything", null), false, "null hash did not return false");
assert.equal(await verifyPassword("anything", "not-a-hash"), false, "corrupt hash did not return false");
assert.equal(await verifyPassword("anything", "scrypt$1$2$3$bad"), false, "short hash did not return false");

// unicode normalisation, so the same typed password matches across platforms
const nfd = await hashPassword("café");
assert.equal(await verifyPassword("café", nfd), true, "NFC/NFD forms of the same password do not match");

console.log("ok - password hashing round-trips, salts, normalises, and fails closed");
