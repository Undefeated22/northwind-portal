"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

export type ConsentResult = { ok: true } | { ok: false; error: string };

async function evidence() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: h.get("user-agent") ?? null,
  };
}

/**
 * Record consent for the version currently in force.
 *
 * The version is read on the SERVER, never taken from the client — otherwise a
 * caller could claim to have accepted a version it was never shown.
 */
export async function grantConsent(integrationKey: string): Promise<ConsentResult> {
  const { userId } = await requireSession();

  const integration = await db.thirdPartyIntegration.findUnique({
    where: { key: integrationKey },
    select: { id: true, currentTermsVersion: true, isActive: true },
  });
  if (!integration || !integration.isActive) return { ok: false, error: "That service is not available." };

  const { ip, userAgent } = await evidence();

  await db.$transaction(async (tx) => {
    await tx.thirdPartyConsent.create({
      data: {
        integrationId: integration.id,
        userId,
        action: "GRANTED",
        termsVersion: integration.currentTermsVersion,
        ip,
        userAgent,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "integration.consent.granted",
        entityType: "ThirdPartyIntegration",
        entityId: `${integration.id}@${integration.currentTermsVersion}`,
        ip,
      },
    });
  });

  revalidatePath("/app/tools", "layout");
  revalidatePath("/app/security");
  return { ok: true };
}

/** Withdraw consent. A new row, never an edit — the grant stays in the trail. */
export async function revokeConsent(integrationKey: string): Promise<ConsentResult> {
  const { userId } = await requireSession();

  const integration = await db.thirdPartyIntegration.findUnique({
    where: { key: integrationKey },
    select: { id: true, currentTermsVersion: true },
  });
  if (!integration) return { ok: false, error: "That service is not available." };

  const { ip, userAgent } = await evidence();

  await db.$transaction(async (tx) => {
    await tx.thirdPartyConsent.create({
      data: {
        integrationId: integration.id,
        userId,
        action: "REVOKED",
        termsVersion: integration.currentTermsVersion,
        ip,
        userAgent,
      },
    });
    await tx.auditLog.create({
      data: {
        actorUserId: userId,
        action: "integration.consent.revoked",
        entityType: "ThirdPartyIntegration",
        entityId: integration.id,
        ip,
      },
    });
  });

  revalidatePath("/app/tools", "layout");
  revalidatePath("/app/security");
  return { ok: true };
}
