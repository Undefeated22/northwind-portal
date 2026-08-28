"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { PlatformError } from "@/lib/providers/trading-platform";
import { platformProviderFor } from "./session";

export type ConnectResult =
  | {
      ok: true;
      /** Everything safe to render. The token itself never leaves the server. */
      session: { platform: string; scope: string[]; expiresAt: string; ttlSeconds: number };
      message: string;
    }
  | { ok: false; error: string };

const input = z.object({ accountId: z.string().min(1) });

/**
 * Broker a platform session for one of the caller's own accounts.
 *
 * No password is collected here, because there is no field for one anywhere in
 * this flow. What is exchanged is an opaque secret-store handle the portal holds
 * on the client's behalf, and what comes back is a short-lived token scoped to a
 * single account.
 *
 * The token is deliberately NOT returned to the browser. A bearer token in a
 * client component ends up in the RSC payload, in devtools, and in any error
 * reporter the page loads. Only its scope and expiry are shown.
 */
export async function connectPlatform(raw: unknown): Promise<ConnectResult> {
  const user = await requireUser();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid request." };

  // Ownership is checked here, not inferred from the id the browser sent.
  const account = await db.tradingAccount.findFirst({
    where: { id: parsed.data.accountId, userId: user.id },
    select: { id: true, number: true, kind: true, status: true },
  });
  if (!account) return { ok: false, error: "That account is not available." };
  if (account.status !== "ACTIVE") {
    return { ok: false, error: `Account ${account.number} is ${account.status.toLowerCase()} and cannot be connected.` };
  }

  const { provider, known } = await platformProviderFor(user.id);
  if (!known.has(account.id)) {
    return {
      ok: false,
      error: `No platform credential is registered for account ${account.number}. Support can provision one.`,
    };
  }

  const h = await headers();
  const cred = await db.platformCredentialRef.findUnique({
    where: { accountId: account.id },
    select: { secretRef: true },
  });
  if (!cred) return { ok: false, error: "No platform credential is registered for that account." };

  try {
    const session = await provider.brokerSession({
      accountId: account.id,
      credentialRef: cred.secretRef as never,
      // Bound to the caller so a leaked token is not portable.
      client: {
        ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined,
        userAgent: h.get("user-agent") ?? undefined,
      },
    });

    await db.platformCredentialRef.update({
      where: { accountId: account.id },
      data: { lastBrokeredAt: new Date() },
    });

    revalidatePath("/app/tools/hubx");
    return {
      ok: true,
      session: {
        platform: session.platform,
        scope: [...session.scope],
        expiresAt: session.expiresAt,
        ttlSeconds: session.ttlSeconds,
      },
      message: `Connected account ${account.number}. The session expires in ${session.ttlSeconds} seconds.`,
    };
  } catch (e) {
    // A PlatformError carries a machine-readable code and never a credential.
    if (e instanceof PlatformError) return { ok: false, error: e.message };
    return { ok: false, error: "The platform did not accept the session request." };
  }
}
