"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { generateSecret, verifyTotp, otpauthUri } from "./totp";
import { demoSecretStore, hashRecoveryCode } from "./secret-store";
import { BRAND } from "@/config/brand";

export type TwoFactorResult =
  | { ok: true; message: string }
  | { ok: false; error: string };

export type EnrolStart =
  | { ok: true; secret: string; uri: string }
  | { ok: false; error: string };

/**
 * Begin TOTP enrolment.
 *
 * The secret is generated, stored encrypted, and the method row is written
 * UNCONFIRMED. An unconfirmed method never counts as a factor — the client has
 * to prove the code works first, or a mistyped setup would lock them out of
 * their own withdrawals.
 *
 * The secret is returned to the browser exactly once, because the client must
 * see it to enrol. It is never returned again; there is no endpoint that reads
 * it back.
 */
export async function startTotpEnrolment(): Promise<EnrolStart> {
  const user = await requireUser();

  const existing = await db.twoFactorMethod.findFirst({
    where: { userId: user.id, kind: "TOTP", confirmedAt: { not: null } },
    select: { id: true },
  });
  if (existing) return { ok: false, error: "Two-factor is already set up on this account." };

  // Any abandoned attempt is cleared first, along with its stored secret, so a
  // half-finished enrolment cannot leave a live secret behind.
  const stale = await db.twoFactorMethod.findMany({
    where: { userId: user.id, kind: "TOTP", confirmedAt: null },
    select: { id: true, secretRef: true },
  });
  for (const s of stale) {
    await demoSecretStore.destroy(s.secretRef);
    await db.twoFactorMethod.delete({ where: { id: s.id } });
  }

  const secret = generateSecret();
  const secretRef = await demoSecretStore.put(secret);
  await db.twoFactorMethod.create({
    data: { userId: user.id, kind: "TOTP", secretRef, confirmedAt: null },
  });

  return { ok: true, secret, uri: otpauthUri(secret, user.email, BRAND.name) };
}

// Wide enough for a 6-digit TOTP or an XXXX-XXXX recovery code.
const codeSchema = z.object({ code: z.string().trim().min(6).max(12) });

/**
 * Confirm enrolment by proving a code.
 *
 * Only on success is the method confirmed and recovery codes issued. The codes
 * are returned once and stored as SHA-256 — a recovery code that can be read
 * back out of the database is a password reset for anyone with a query console.
 */
export async function confirmTotpEnrolment(raw: unknown): Promise<
  TwoFactorResult & { recoveryCodes?: string[] }
> {
  const user = await requireUser();
  const parsed = codeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Enter the 6-digit code from your app." };

  const method = await db.twoFactorMethod.findFirst({
    where: { userId: user.id, kind: "TOTP", confirmedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, secretRef: true },
  });
  if (!method) return { ok: false, error: "Start the setup again — there is nothing to confirm." };

  const secret = await demoSecretStore.get(method.secretRef);
  if (!secret) return { ok: false, error: "That setup could not be read. Start again." };

  if (!verifyTotp(secret, parsed.data.code)) {
    return { ok: false, error: "That code is not right. Check your phone's clock and try the current code." };
  }

  // Ten single-use codes, shown once. Formatted in two blocks so they can be
  // read aloud or written down without transcription errors.
  const codes = Array.from({ length: 10 }, () => {
    const raw32 = randomBytes(5).toString("hex").toUpperCase().slice(0, 8);
    return `${raw32.slice(0, 4)}-${raw32.slice(4)}`;
  });

  await db.$transaction(async (tx) => {
    await tx.twoFactorMethod.update({
      where: { id: method.id },
      data: { confirmedAt: new Date() },
    });
    await tx.recoveryCode.createMany({
      data: codes.map((c) => ({ userId: user.id, codeHash: hashRecoveryCode(c) })),
    });
    await tx.securityEvent.create({
      data: { userId: user.id, kind: "TWO_FACTOR_ENROLLED", ip: null },
    });
  });

  revalidatePath("/app/security");
  return {
    ok: true,
    message: "Two-factor is on. Save these recovery codes — they are shown once.",
    recoveryCodes: codes,
  };
}

/**
 * Remove the factor.
 *
 * Requires a current code, so someone who has the session but not the phone
 * cannot strip the protection off. The stored secret is destroyed rather than
 * orphaned, and unused recovery codes go with it.
 */
export async function removeTotp(raw: unknown): Promise<TwoFactorResult> {
  const user = await requireUser();
  const parsed = codeSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Enter a current code to switch two-factor off." };

  const method = await db.twoFactorMethod.findFirst({
    where: { userId: user.id, kind: "TOTP", confirmedAt: { not: null } },
    select: { id: true, secretRef: true },
  });
  if (!method) return { ok: false, error: "Two-factor is not set up on this account." };

  const secret = await demoSecretStore.get(method.secretRef);
  // A code is required even when the secret cannot be read: failing open here
  // would make an unreadable secret the way to remove the factor.
  const byTotp = secret !== null && verifyTotp(secret, parsed.data.code);

  // A recovery code is the documented way back in when the phone is gone, and
  // this is where it is spent. Issuing ten codes that nothing could ever redeem
  // made the promise on the enrolment screen false.
  let recoveryId: string | null = null;
  if (!byTotp) {
    const candidate = await db.recoveryCode.findFirst({
      where: { userId: user.id, codeHash: hashRecoveryCode(parsed.data.code), usedAt: null },
      select: { id: true },
    });
    recoveryId = candidate?.id ?? null;
  }

  if (!byTotp && !recoveryId) {
    return { ok: false, error: "That is not a current code or an unused recovery code." };
  }

  await db.$transaction(async (tx) => {
    // Marked used BEFORE the rest is cleared, so a spent code is recorded as
    // spent rather than deleted alongside the unused ones.
    if (recoveryId) {
      await tx.recoveryCode.update({ where: { id: recoveryId }, data: { usedAt: new Date() } });
    }
    await tx.recoveryCode.deleteMany({ where: { userId: user.id, usedAt: null } });
    await tx.twoFactorMethod.delete({ where: { id: method.id } });
    await tx.securityEvent.create({
      data: { userId: user.id, kind: "TWO_FACTOR_REMOVED", ip: null },
    });
  });
  await demoSecretStore.destroy(method.secretRef);

  revalidatePath("/app/security");
  return { ok: true, message: "Two-factor is off. Your recovery codes no longer work." };
}
