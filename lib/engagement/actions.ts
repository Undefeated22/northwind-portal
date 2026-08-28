"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";

export type EngagementResult = { ok: true; message: string } | { ok: false; error: string };

async function ip() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/* ─────────────────────────── competitions ──────────────────────────────── */

export async function joinCompetition(slug: string, accountId: string): Promise<EngagementResult> {
  const user = await requireUser();
  if (user.kycStatus !== "approved") {
    return { ok: false, error: "Verification is required before entering a competition." };
  }
  const addr = await ip();

  try {
    const message = await db.$transaction(async (tx) => {
      const competition = await tx.competition.findUnique({
        where: { slug },
        select: { id: true, name: true, status: true, endsAt: true },
      });
      if (!competition) throw new Error("MISSING");
      // A competition that has ended cannot be joined — the reference's countdown
      // simply ran to zero and left the button live.
      if (!["LIVE", "UPCOMING"].includes(competition.status)) throw new Error("CLOSED");
      if (competition.endsAt <= new Date()) throw new Error("CLOSED");

      const account = await tx.tradingAccount.findFirst({
        where: { id: accountId, userId: user.id, kind: "LIVE" },
        select: { id: true, nickname: true, currency: true, scale: true },
      });
      if (!account) throw new Error("NO_ACCOUNT");

      const existing = await tx.competitionParticipant.findFirst({
        where: { competitionId: competition.id, accountId: account.id },
        select: { id: true },
      });
      if (existing) throw new Error("ALREADY");

      await tx.competitionParticipant.create({
        data: {
          competitionId: competition.id, userId: user.id, accountId: account.id,
          currency: account.currency, scale: account.scale,
        },
      });
      await tx.notification.create({
        data: {
          userId: user.id, channel: "COMPETITION",
          title: `Entered ${competition.name}`,
          body: `${account.nickname} is now ranked. Standings update hourly.`,
          actionUrl: "/app/competitions",
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "competition.joined",
          entityType: "Competition", entityId: competition.id,
          after: { accountId: account.id }, ip: addr,
        },
      });
      return `You are entered in ${competition.name} with ${account.nickname}.`;
    });

    revalidatePath("/app/competitions");
    return { ok: true, message };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "MISSING") return { ok: false, error: "That competition no longer exists." };
    if (m === "CLOSED") return { ok: false, error: "That competition has closed to new entrants." };
    if (m === "NO_ACCOUNT") return { ok: false, error: "Choose one of your own live accounts." };
    if (m === "ALREADY") return { ok: false, error: "That account is already entered." };
    return { ok: false, error: "Could not enter the competition." };
  }
}

/* ───────────────────────────── rewards ─────────────────────────────────── */

export async function redeemReward(rewardId: string): Promise<EngagementResult> {
  const user = await requireUser();
  const addr = await ip();

  try {
    const message = await db.$transaction(async (tx) => {
      const reward = await tx.reward.findUnique({
        where: { id: rewardId },
        select: { id: true, title: true, pointsCost: true, stock: true, status: true },
      });
      if (!reward || reward.status !== "ACTIVE") throw new Error("UNAVAILABLE");
      if (reward.stock !== null && reward.stock <= 0) throw new Error("OUT_OF_STOCK");

      // The balance is the SUM of the ledger, read inside the transaction so a
      // second redemption cannot race the first past the same points.
      const sum = await tx.pointsEntry.aggregate({
        where: { userId: user.id }, _sum: { delta: true },
      });
      const balance = sum._sum.delta ?? 0n;
      const cost = BigInt(reward.pointsCost);
      if (balance < cost) throw new Error(`SHORT:${(cost - balance).toString()}`);

      await tx.pointsEntry.create({
        data: { userId: user.id, delta: -cost, reason: "REDEEMED", sourceRef: reward.id },
      });
      await tx.rewardRedemption.create({
        data: { userId: user.id, rewardId: reward.id, pointsSpent: reward.pointsCost, status: "PENDING" },
      });
      if (reward.stock !== null) {
        await tx.reward.update({
          where: { id: reward.id },
          data: { stock: { decrement: 1 }, ...(reward.stock - 1 <= 0 ? { status: "OUT_OF_STOCK" } : {}) },
        });
      }
      await tx.notification.create({
        data: {
          userId: user.id, channel: "REWARD",
          title: `${reward.title} redeemed`,
          body: `${reward.pointsCost.toLocaleString("en-US")} points spent. We will confirm once it is fulfilled.`,
          actionUrl: "/app/rewards",
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "reward.redeemed",
          entityType: "Reward", entityId: reward.id,
          after: { pointsSpent: reward.pointsCost }, ip: addr,
        },
      });
      return `${reward.title} redeemed.`;
    });

    revalidatePath("/app/rewards");
    revalidatePath("/app", "layout");
    return { ok: true, message };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAVAILABLE") return { ok: false, error: "That reward is not available." };
    if (m === "OUT_OF_STOCK") return { ok: false, error: "That reward is out of stock." };
    if (m.startsWith("SHORT:")) {
      return { ok: false, error: `You need ${Number(m.slice(6)).toLocaleString("en-US")} more points.` };
    }
    return { ok: false, error: "Could not redeem. No points were spent." };
  }
}

/* ──────────────────────────── promotions ───────────────────────────────── */

export async function enrolPromotion(promotionId: string): Promise<EngagementResult> {
  const user = await requireUser();
  const addr = await ip();

  try {
    const message = await db.$transaction(async (tx) => {
      const promo = await tx.promotion.findUnique({
        where: { id: promotionId },
        select: { id: true, title: true, status: true, endsAt: true },
      });
      if (!promo || promo.status !== "LIVE") throw new Error("CLOSED");
      if (promo.endsAt && promo.endsAt <= new Date()) throw new Error("CLOSED");

      const existing = await tx.promotionEnrollment.findFirst({
        where: { promotionId: promo.id, userId: user.id }, select: { id: true },
      });
      if (existing) throw new Error("ALREADY");

      await tx.promotionEnrollment.create({
        data: { promotionId: promo.id, userId: user.id, status: "ENROLLED" },
      });
      await tx.notification.create({
        data: {
          userId: user.id, channel: "PROMOTION",
          title: `Opted in to ${promo.title}`,
          body: "Check the terms for what you need to do to qualify.",
          actionUrl: "/app/promotions",
        },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: user.id, action: "promotion.enrolled",
          entityType: "Promotion", entityId: promo.id, ip: addr,
        },
      });
      return `You are opted in to ${promo.title}.`;
    });

    revalidatePath("/app/promotions");
    return { ok: true, message };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "CLOSED") return { ok: false, error: "That promotion is no longer open." };
    if (m === "ALREADY") return { ok: false, error: "You are already opted in." };
    return { ok: false, error: "Could not opt in." };
  }
}
