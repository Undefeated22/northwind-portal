import "server-only";
import { db } from "@/lib/db";
import { verifyTotp } from "./totp";
import { demoSecretStore } from "./secret-store";

/**
 * The second factor, at the point it actually protects something.
 *
 * Enrolment on its own is an inert control: this repo shipped TOTP setup while
 * the withdrawal step still compared against a fixed "000000", so a client could
 * enrol, be told "withdrawals require a second factor", and find their real
 * authenticator code REJECTED while the demo code kept working.
 *
 * With a factor enrolled, the enrolled factor is the only thing that opens the
 * step — the demo code stops working, which is the whole point of enrolling.
 * Without one, the prototype's fixed code still applies, and every surface that
 * offers it says so.
 */

export const DEMO_STEP_UP_CODE = "000000";

export type StepUp =
  | { ok: true; via: "totp" | "demo" }
  | { ok: false; error: string };

export async function verifyStepUp(userId: string, submitted: string): Promise<StepUp> {
  const code = submitted.trim();

  const method = await db.twoFactorMethod.findFirst({
    where: { userId, kind: "TOTP", confirmedAt: { not: null } },
    select: { secretRef: true },
  });

  if (method) {
    const secret = await demoSecretStore.get(method.secretRef);
    // Fail closed: an unreadable secret must not silently fall back to the demo
    // code, or losing the encryption key would downgrade everyone's security to
    // a value printed on the screen.
    if (!secret) {
      return { ok: false, error: "Your second factor could not be checked. Contact support rather than retrying." };
    }
    if (verifyTotp(secret, code)) return { ok: true, via: "totp" };
    return { ok: false, error: "That code is not right. Check your authenticator app." };
  }

  if (code !== DEMO_STEP_UP_CODE) {
    return { ok: false, error: `That code is not correct. In this prototype the code is ${DEMO_STEP_UP_CODE}.` };
  }
  return { ok: true, via: "demo" };
}

/** Whether this user has a confirmed factor — for copy that must not overstate. */
export async function hasConfirmedFactor(userId: string): Promise<boolean> {
  const n = await db.twoFactorMethod.count({
    where: { userId, kind: "TOTP", confirmedAt: { not: null } },
  });
  return n > 0;
}
