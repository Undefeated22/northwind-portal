import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

/**
 * Third-party consent.
 *
 * Consent is per user, per integration, per TERMS VERSION. Bumping
 * `currentTermsVersion` re-prompts everyone automatically, because the check
 * below compares versions rather than reading a boolean somebody has to
 * remember to reset.
 *
 * The table is append-only: one row per event, GRANTED or REVOKED. Current
 * state is the latest row, so a withdrawal is never overwritten by a later
 * re-acceptance.
 */

export type IntegrationView = {
  id: string;
  key: string;
  displayName: string;
  vendor: string;
  dataShared: string;
  currentTermsVersion: string;
  isActive: boolean;
};

export const getIntegration = cache(async (key: string): Promise<IntegrationView | null> =>
  db.thirdPartyIntegration.findUnique({
    where: { key },
    select: {
      id: true, key: true, displayName: true, vendor: true,
      dataShared: true, currentTermsVersion: true, isActive: true,
    },
  }),
);

export type ConsentState =
  | { status: "granted"; version: string; acceptedAt: Date }
  | { status: "needed"; reason: "never" | "revoked" | "outdated"; previousVersion?: string };

/**
 * Whether the signed-in user has live consent for the CURRENT version.
 * Anything else is "needed", with the reason, so the dialog can explain itself.
 */
export const getConsent = cache(async (integration: IntegrationView): Promise<ConsentState> => {
  const { userId } = await requireSession();

  const latest = await db.thirdPartyConsent.findFirst({
    where: { integrationId: integration.id, userId },
    orderBy: { acceptedAt: "desc" },
    select: { action: true, termsVersion: true, acceptedAt: true },
  });

  if (!latest) return { status: "needed", reason: "never" };
  if (latest.action === "REVOKED") {
    return { status: "needed", reason: "revoked", previousVersion: latest.termsVersion };
  }
  if (latest.termsVersion !== integration.currentTermsVersion) {
    return { status: "needed", reason: "outdated", previousVersion: latest.termsVersion };
  }
  return { status: "granted", version: latest.termsVersion, acceptedAt: latest.acceptedAt };
});

/** Every integration the user has ever consented to — for the security centre. */
export const listConsents = cache(async () => {
  const { userId } = await requireSession();
  const rows = await db.thirdPartyConsent.findMany({
    where: { userId },
    orderBy: { acceptedAt: "desc" },
    select: {
      id: true, action: true, termsVersion: true, acceptedAt: true,
      integration: { select: { key: true, displayName: true, vendor: true, currentTermsVersion: true } },
    },
  });
  return rows;
});
