import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * TOTP, RFC 6238. No dependency — it is an HMAC over a time counter.
 *
 * Pure and clock-injectable so checks/totp.mts can run it against the test
 * vectors published in the RFC. Those vectors are external ground truth: a check
 * built on them cannot be a mirror of this implementation, which is the failure
 * mode four of this repo's checks were found to have.
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** RFC 4648 base32, unpadded — what authenticator apps expect in an otpauth URI. */
export function base32Encode(bytes: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    const idx = BASE32.indexOf(c);
    if (idx === -1) throw new Error(`base32Decode: "${c}" is not a base32 character`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A fresh shared secret. 20 bytes is the RFC's SHA-1 recommendation. */
export const generateSecret = (): string => base32Encode(randomBytes(20));

export type TotpOptions = {
  /** Seconds per step. 30 is universal; anything else breaks every authenticator. */
  stepSeconds?: number;
  digits?: number;
  /** Unix seconds. Injected so this stays pure and testable. */
  nowSeconds?: number;
};

/** The code for one counter value. Exported for the RFC vectors, which fix T. */
export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const buf = Buffer.alloc(8);
  // Counter is a 64-bit big-endian integer. Written as two 32-bit halves
  // because a JS number cannot hold the full range exactly.
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);

  const mac = createHmac("sha1", secret).update(buf).digest();
  // Dynamic truncation, RFC 4226 §5.3.
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);
  return (bin % 10 ** digits).toString().padStart(digits, "0");
}

export function totp(secretBase32: string, opts: TotpOptions = {}): string {
  const step = opts.stepSeconds ?? 30;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  return hotp(base32Decode(secretBase32), Math.floor(now / step), opts.digits ?? 6);
}

/**
 * Verify a submitted code.
 *
 * `window` steps either side absorbs clock drift between the phone and the
 * server — one step (±30s) is the usual allowance. Comparison is constant-time:
 * a length-independent early return leaks how much of a guess was right.
 */
export function verifyTotp(
  secretBase32: string,
  submitted: string,
  opts: TotpOptions & { window?: number } = {},
): boolean {
  const digits = opts.digits ?? 6;
  const cleaned = submitted.replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${digits}}$`).test(cleaned)) return false;

  const step = opts.stepSeconds ?? 30;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const counter = Math.floor(now / step);
  const window = opts.window ?? 1;
  const secret = base32Decode(secretBase32);

  let ok = false;
  // Every candidate is evaluated — no early exit, so the time taken does not
  // reveal which step matched.
  for (let i = -window; i <= window; i++) {
    const candidate = Buffer.from(hotp(secret, counter + i, digits));
    const given = Buffer.from(cleaned);
    if (candidate.length === given.length && timingSafeEqual(candidate, given)) ok = true;
  }
  return ok;
}

/** The URI an authenticator app scans. Never logged — it carries the secret. */
export function otpauthUri(secretBase32: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: "6",
    period: "30",
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
