"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

export type SecurityResult = { ok: true; message: string } | { ok: false; error: string };

/**
 * Revoke another session. Scoped by userId, and the current session cannot
 * revoke itself — signing out is a different, deliberate action.
 */
export async function revokeSession(sessionId: string): Promise<SecurityResult> {
  const session = await requireSession();
  if (sessionId === session.id) {
    return { ok: false, error: "That is this device. Use sign out instead." };
  }

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  const revoked = await db.session.updateMany({
    where: { id: sessionId, userId: session.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count === 0) return { ok: false, error: "That session is already ended." };

  await db.securityEvent.create({
    data: { userId: session.userId, kind: "SESSION_REVOKED", ip },
  });

  revalidatePath("/app/security");
  return { ok: true, message: "Session ended on that device." };
}

/** End every session except this one. */
export async function revokeOtherSessions(): Promise<SecurityResult> {
  const session = await requireSession();
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  const revoked = await db.session.updateMany({
    where: { userId: session.userId, revokedAt: null, NOT: { id: session.id } },
    data: { revokedAt: new Date() },
  });
  if (revoked.count > 0) {
    await db.securityEvent.create({ data: { userId: session.userId, kind: "SESSION_REVOKED", ip } });
  }

  revalidatePath("/app/security");
  return {
    ok: true,
    message: revoked.count
      ? `Signed out of ${revoked.count} other device${revoked.count === 1 ? "" : "s"}.`
      : "There were no other sessions.",
  };
}

export async function removeTrustedDevice(deviceId: string): Promise<SecurityResult> {
  const session = await requireSession();
  const removed = await db.trustedDevice.deleteMany({
    where: { id: deviceId, userId: session.userId },
  });
  if (removed.count === 0) return { ok: false, error: "That device is not on your list." };

  revalidatePath("/app/security");
  return { ok: true, message: "Device removed. It will need the second factor again." };
}
