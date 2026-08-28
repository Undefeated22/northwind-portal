import "server-only";
import { db } from "@/lib/db";
import {
  createMockTradingPlatformProvider,
  type PlatformAccountRegistration,
  type TradingPlatformProvider,
} from "@/lib/providers/trading-platform";
import { secretRef } from "@/lib/providers/secret-ref";
import { entitlementsFor } from "./entitlements";

/**
 * Pointing the platform vendor at the accounts that actually exist.
 *
 * The mock ships with three fixture accounts. Brokering against those meant the
 * HUBx session panel described a session for an account the signed-in client
 * does not own — it rendered, so nothing complained.
 *
 * The mapping from a trading account to its credential handle lives in
 * `PlatformCredentialRef`, one row per account, holding an opaque secret-store
 * handle and never a credential. That is the registry the provider is
 * configured with, which is how a real vendor integration works too.
 */

/** Build a provider configured with this user's own accounts. */
export async function platformProviderFor(userId: string): Promise<{
  provider: TradingPlatformProvider;
  known: Set<string>;
}> {
  const rows = await db.platformCredentialRef.findMany({
    where: { account: { userId } },
    select: {
      secretRef: true,
      accountId: true,
      account: { select: { kind: true, platform: { select: { kind: true } } } },
    },
  });

  const accounts: Record<string, PlatformAccountRegistration> = {};
  for (const r of rows) {
    accounts[r.accountId] = {
      platform: r.account.platform.kind === "MT4" ? "MT4" : "MT5",
      credentialRef: secretRef(r.secretRef),
      entitlements: entitlementsFor(r.account.kind),
    };
  }

  return {
    provider: createMockTradingPlatformProvider({ accounts }),
    known: new Set(Object.keys(accounts)),
  };
}
