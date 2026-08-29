import "server-only";
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, createHash } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Where a shared secret actually lives.
 *
 * TwoFactorMethod.secretRef is documented as "an opaque handle into the secret
 * store... not the shared secret, not reversible into either". That contract
 * needs a store to point at, and a TOTP secret must be retrievable — unlike a
 * password, it cannot be one-way hashed, because verifying a code means
 * recomputing an HMAC from the original bytes.
 *
 * So it is encrypted at rest with AES-256-GCM, the same envelope shape a KMS
 * gives you, with the key held outside the row. In production that key comes
 * from a key manager and rotates; here it comes from SECRET_STORE_KEY. The
 * interface is the point: swapping this for a real KMS is a binding change.
 *
 * The ciphertext never leaves this module, and no caller can ask for a secret
 * without the handle that the row holds.
 */

export interface SecretStore {
  /** Store a secret and return the opaque handle to record. */
  put(secret: string): Promise<string>;
  /** Retrieve by handle, or null if it is unknown or has been destroyed. */
  get(handle: string): Promise<string | null>;
  /** Irreversible. Called when a factor is removed. */
  destroy(handle: string): Promise<void>;
}

/**
 * A local key is a prototype affordance, not a production design. It is derived
 * rather than used raw so a short or non-hex env value still yields 32 bytes,
 * and the fallback is explicit: without the variable this is a DEMO key and the
 * secrets it protects are only as private as the repository.
 */
function key(): Buffer {
  const material = process.env.SECRET_STORE_KEY ?? "northwind-demo-secret-store-key";
  return scryptSync(material, "northwind.secret-store.v1", 32);
}

const HANDLE_PREFIX = "sref_";

export const demoSecretStore: SecretStore = {
  async put(secret) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(), iv);
    const ct = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();

    // The handle is random, not derived from the secret: a derived handle is a
    // fingerprint of the thing it is meant to hide.
    const handle = HANDLE_PREFIX + randomBytes(24).toString("base64url");
    await db.storedSecret.create({
      data: {
        handle,
        iv: iv.toString("base64"),
        tag: tag.toString("base64"),
        ciphertext: ct.toString("base64"),
      },
    });
    return handle;
  },

  async get(handle) {
    const row = await db.storedSecret.findUnique({
      where: { handle },
      select: { iv: true, tag: true, ciphertext: true },
    });
    if (!row) return null;
    try {
      const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(row.iv, "base64"));
      decipher.setAuthTag(Buffer.from(row.tag, "base64"));
      return Buffer.concat([
        decipher.update(Buffer.from(row.ciphertext, "base64")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      // A failed tag means the ciphertext or the key changed. Refuse rather than
      // return anything: a wrong secret silently locks every code out.
      return null;
    }
  },

  async destroy(handle) {
    await db.storedSecret.deleteMany({ where: { handle } });
  },
};

/** SHA-256 of one recovery code. The code itself is shown once and never stored. */
export const hashRecoveryCode = (code: string): string =>
  createHash("sha256").update(code.replace(/\s+/g, "").toUpperCase()).digest("hex");
