/**
 * The only credential shape the provider layer admits.
 *
 * A raw password, API key or shared secret is never accepted, stored, logged or
 * returned by anything in `lib/providers`. What travels is an opaque handle to a
 * secret held in a secret manager.
 *
 * This lives in its own module because BrokerProvider and TradingPlatformProvider
 * both traffic in credential handles. The broker previously typed the same
 * concept as a bare `string` and minted `secret://mt5/...`, which could never
 * pass `secretRef()` validation, so the handle the broker handed out could never
 * be given to the only method that consumes one. One vocabulary, enforced at
 * both ends by the branded type.
 */
export type SecretRef = string & { readonly __brand: "SecretRef" };

const SHAPE = /^sref_[A-Za-z0-9_-]{8,64}$/;

/** The sole constructor. Refuses anything that looks like an actual credential. */
export function secretRef(handle: string): SecretRef {
  if (!SHAPE.test(handle)) {
    throw new Error(
      `secretRef: expected an opaque handle matching ${SHAPE}, got a value of length ${handle.length}. ` +
        "Never pass a real credential through this layer.",
    );
  }
  return handle as SecretRef;
}

/** Deterministic handle for demo fixtures. Not a secret, and not derived from one. */
export function demoSecretRef(kind: string, id: string): SecretRef {
  const body = `${kind}_${id}`.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 58);
  return secretRef(`sref_${body.padEnd(8, "0")}`);
}
