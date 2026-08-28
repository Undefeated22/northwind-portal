"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireUser, requireSession } from "@/lib/auth/dal";
import { riskBand } from "./risk";

export type CopyResult = { ok: true; message: string } | { ok: false; error: string };

/**
 * Start copying a strategy.
 *
 * Copying commits real capital to someone else's decisions, so this is gated on
 * verification like any other money movement, and an extreme-risk strategy has
 * to be acknowledged rather than silently accepted.
 */
export async function followProvider(slug: string, accountId: string, acknowledgedRisk: boolean): Promise<CopyResult> {
  const user = await requireUser();
  if (user.kycStatus !== "approved") {
    return { ok: false, error: "Verification is required before copying a strategy." };
  }

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  try {
    const message = await db.$transaction(async (tx) => {
      const provider = await tx.copyProvider.findUnique({
        where: { slug },
        select: {
          id: true, displayName: true, status: true, minAllocationMinor: true,
          performance: { orderBy: { asOf: "desc" }, take: 1, select: { riskScore: true, maxDrawdownBps: true } },
        },
      });
      if (!provider || provider.status !== "ACTIVE") throw new Error("UNAVAILABLE");

      const risk = provider.performance[0]?.riskScore ?? 0;
      // An extreme-risk strategy needs an explicit acknowledgement. Letting it
      // through on one click is how someone ends up in a 90% drawdown they never
      // agreed to.
      if (riskBand(risk) === "extreme" && !acknowledgedRisk) throw new Error("RISK");

      // Ownership: the account must be the caller's.
      const account = await tx.tradingAccount.findFirst({
        where: { id: accountId, userId: user.id, kind: "LIVE" },
        select: { id: true, nickname: true },
      });
      if (!account) throw new Error("NO_ACCOUNT");

      const existing = await tx.copyFollower.findFirst({
        where: { providerId: provider.id, accountId: account.id },
        select: { id: true, status: true },
      });
      if (existing?.status === "ACTIVE") throw new Error("ALREADY");

      if (existing) {
        await tx.copyFollower.update({
          where: { id: existing.id },
          data: { status: "ACTIVE", startedAt: new Date(), stoppedAt: null },
        });
      } else {
        await tx.copyFollower.create({
          data: {
            providerId: provider.id, userId: user.id, accountId: account.id,
            status: "ACTIVE", allocationMode: "PROPORTIONAL",
            maxDrawdownStopBps: 3_000,
          },
        });
      }

      await tx.copyProvider.update({
        where: { id: provider.id },
        data: { followerCount: { increment: existing ? 0 : 1 } },
      });
      await tx.notification.create({
        data: {
          userId: user.id, channel: "TRADING",
          title: `Now copying ${provider.displayName}`,
          body: `${account.nickname} will mirror this strategy. It stops automatically at a 30% drawdown.`,
          actionUrl: "/app/copy/following",
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "copy.started",
          entityType: "CopyProvider", entityId: provider.id,
          after: { accountId: account.id, riskScore: risk }, ip,
        },
      });

      return `Now copying ${provider.displayName} on ${account.nickname}.`;
    });

    revalidatePath("/app/copy", "layout");
    return { ok: true, message };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAVAILABLE") return { ok: false, error: "That strategy is not accepting followers." };
    if (m === "NO_ACCOUNT") return { ok: false, error: "Choose one of your own live accounts." };
    if (m === "ALREADY") return { ok: false, error: "You already copy this strategy on that account." };
    if (m === "RISK") {
      return { ok: false, error: "This strategy is rated extreme risk. Tick the acknowledgement to continue." };
    }
    return { ok: false, error: "Could not start copying. Nothing was changed." };
  }
}

/** Stop copying. The follower row is closed, never deleted — the history stands. */
export async function unfollowProvider(slug: string): Promise<CopyResult> {
  const { userId } = await requireSession();
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

  const provider = await db.copyProvider.findUnique({
    where: { slug }, select: { id: true, displayName: true },
  });
  if (!provider) return { ok: false, error: "That strategy no longer exists." };

  await db.$transaction(async (tx) => {
    const updated = await tx.copyFollower.updateMany({
      where: { providerId: provider.id, userId, status: "ACTIVE" },
      data: { status: "STOPPED", stoppedAt: new Date() },
    });
    if (updated.count > 0) {
      await tx.copyProvider.update({
        where: { id: provider.id },
        data: { followerCount: { decrement: updated.count } },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId, action: "copy.stopped",
          entityType: "CopyProvider", entityId: provider.id, ip,
        },
      });
    }
  });

  revalidatePath("/app/copy", "layout");
  return { ok: true, message: `Stopped copying ${provider.displayName}. Open positions are unaffected.` };
}
