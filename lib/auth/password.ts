// No `server-only` guard here on purpose: this module is pure node:crypto with
// no request context, and the seed script runs it outside Next's bundler. The
// `node:` imports already make it unbundlable for the client.
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (
  password: string | Buffer,
  salt: string | Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

/**
 * scrypt from node:crypto, not a dependency.
 *
 * OWASP lists scrypt as an acceptable password KDF alongside argon2id, and it
 * ships in the standard library, so a native module is not worth adding here.
 * Parameters follow the OWASP second configuration: N=2^16, r=8, p=2, which
 * costs roughly 64 MB per verification. That cost is the point — it is also why
 * sign-in must be rate limited, since each attempt is 64 MB of work.
 */
const N = 2 ** 16;
const R = 8;
const P = 2;
const KEYLEN = 32;
const MAXMEM = 192 * 1024 * 1024;

/** `scrypt$N$r$p$salt$hash`, all base64url. Self-describing so params can change. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFKC"), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return ["scrypt", N, R, P, salt.toString("base64url"), key.toString("base64url")].join("$");
}

/**
 * Constant-time verification. Returns false rather than throwing on a malformed
 * stored value, so a corrupt row cannot be distinguished from a wrong password.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) {
    // Still burn comparable work, so "no such user" and "wrong password" cannot
    // be told apart by timing.
    await scrypt("timing-equaliser", randomBytes(16), KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
    return false;
  }
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  const [, n, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAXMEM,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
