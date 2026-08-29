"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { personalSchema, addressSchema as kycAddressSchema } from "@/lib/kyc/schema";
import { fourEyesDecision } from "./four-eyes";
import {
  requirePermission, auditIn, requestIp, AdminError,
} from "./dal";
import { FOUR_EYES_THRESHOLD_MINOR, ROLE_PERMISSIONS, PERMISSIONS } from "./permissions";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const fail = (error: unknown): ActionResult =>
  error instanceof AdminError
    ? { ok: false, error: error.message }
    : { ok: false, error: "Something went wrong. The change was not applied." };

/* ─────────────────────────────── users ─────────────────────────────────── */

export async function setUserStatus(userId: string, status: "ACTIVE" | "SUSPENDED"): Promise<ActionResult> {
  try {
    const staff = await requirePermission("users.suspend");
    if (userId === staff.id) return { ok: false, error: "You cannot suspend your own account." };
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const before = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { status: true } });
      await tx.user.update({ where: { id: userId }, data: { status } });
      // A suspension kills every live session in the same breath.
      if (status === "SUSPENDED") {
        await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.securityEvent.create({ data: { userId, kind: "ACCOUNT_LOCKED", ip } });
      } else {
        await tx.securityEvent.create({ data: { userId, kind: "ACCOUNT_UNLOCKED", ip } });
      }
      await auditIn(tx, {
        actorUserId: staff.id, action: `user.${status.toLowerCase()}`,
        entityType: "User", entityId: userId,
        before: { status: before.status }, after: { status }, ip,
      });
    });

    revalidatePath("/admin/users", "layout");
    return { ok: true, message: status === "SUSPENDED" ? "Account suspended and sessions revoked." : "Account reactivated." };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────────── KYC ───────────────────────────────────── */

const decision = z.object({
  caseId: z.string().min(1),
  outcome: z.enum(["APPROVED", "REJECTED", "ACTION_REQUIRED"]),
  reason: z.string().max(500).optional(),
});

export async function decideKycCase(input: z.infer<typeof decision>): Promise<ActionResult> {
  const parsed = decision.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid decision." };
  const { caseId, outcome, reason } = parsed.data;

  try {
    const staff = await requirePermission("kyc.decide");
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const kycCase = await tx.kycCase.findUniqueOrThrow({
        where: { id: caseId },
        select: { id: true, status: true, userId: true, cycle: true },
      });
      if (!["IN_REVIEW", "ACTION_REQUIRED", "IN_PROGRESS"].includes(kycCase.status)) {
        throw new AdminError("conflict", `This case is ${kycCase.status} and can no longer be decided.`);
      }
      if (outcome !== "APPROVED" && !reason?.trim()) {
        throw new AdminError("invalid", "A rejection or information request needs a reason the client will see.");
      }

      await tx.kycCase.update({
        where: { id: caseId },
        data: {
          status: outcome,
          decidedAt: outcome === "ACTION_REQUIRED" ? null : new Date(),
          decisionReason: reason?.trim() || null,
          reviewerId: staff.id,
          ...(outcome === "APPROVED" && {
            level: "FULL",
            nextReviewDueAt: new Date(Date.now() + 365 * 86_400_000),
          }),
        },
      });
      if (outcome === "APPROVED") {
        await tx.user.update({ where: { id: kycCase.userId }, data: { status: "ACTIVE" } });

        // Copy what was actually approved onto the profile.
        //
        // The personal and address steps capture legal name, date of birth and
        // residence into KycStep.payload, and nothing carried them across. So
        // Profile — the record every screen renders, and the one Settings locks
        // once verification passes — was never the record that got approved.
        // The lock guarded a name a reviewer had never seen.
        const steps = await tx.kycStep.findMany({
          where: { caseId, key: { in: ["personal", "address"] }, status: "COMPLETE" },
          select: { key: true, payload: true },
        });
        const personal = personalSchema.safeParse(steps.find((x) => x.key === "personal")?.payload);
        const addr = kycAddressSchema.safeParse(steps.find((x) => x.key === "address")?.payload);

        if (personal.success) {
          const dob = Date.parse(`${personal.data.dateOfBirth}T00:00:00Z`);
          await tx.profile.upsert({
            where: { userId: kycCase.userId },
            create: {
              userId: kycCase.userId,
              givenName: personal.data.givenName,
              familyName: personal.data.familyName,
              dateOfBirth: Number.isNaN(dob) ? null : new Date(dob),
              nationality: personal.data.nationality ?? null,
              phone: personal.data.phone ?? null,
            },
            update: {
              givenName: personal.data.givenName,
              familyName: personal.data.familyName,
              dateOfBirth: Number.isNaN(dob) ? null : new Date(dob),
              nationality: personal.data.nationality ?? null,
              phone: personal.data.phone ?? null,
            },
          });
        }

        if (addr.success) {
          const existingAddress = await tx.address.findFirst({
            where: { userId: kycCase.userId, kind: "RESIDENTIAL" },
            select: { id: true },
          });
          const data = {
            line1: addr.data.line1,
            line2: addr.data.line2 || null,
            city: addr.data.city,
            region: addr.data.region || null,
            postalCode: addr.data.postalCode || null,
            country: addr.data.country.toUpperCase(),
          };
          if (existingAddress) {
            await tx.address.update({ where: { id: existingAddress.id }, data });
          } else {
            await tx.address.create({
              data: { ...data, userId: kycCase.userId, kind: "RESIDENTIAL", isPrimary: true },
            });
          }
        }
      }
      await tx.notification.create({
        data: {
          userId: kycCase.userId,
          channel: "SYSTEM",
          title:
            outcome === "APPROVED" ? "Verification approved"
            : outcome === "REJECTED" ? "Verification was not approved"
            : "More information needed",
          body:
            outcome === "APPROVED"
              ? "All platform features are unlocked."
              : reason!.trim(),
          actionUrl: "/app/verify",
        },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: `kyc.${outcome.toLowerCase()}`,
        entityType: "KycCase", entityId: caseId,
        after: { outcome, reason: reason?.trim() || null }, ip,
      });
    });

    revalidatePath("/admin/kyc", "layout");
    return { ok: true, message: `Case ${outcome.toLowerCase().replace("_", " ")}.` };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── withdrawals ───────────────────────────────── */

export async function decideWithdrawal(
  withdrawalId: string,
  outcome: "APPROVE" | "REJECT",
  reason?: string,
): Promise<ActionResult> {
  try {
    const staff = await requirePermission("withdrawals.approve");
    const ip = await requestIp();
    let message = "";

    await db.$transaction(async (tx) => {
      const w = await tx.withdrawal.findUniqueOrThrow({
        where: { id: withdrawalId },
        select: {
          id: true, status: true, amountMinor: true, currency: true, userId: true,
          approvedByUserId: true, secondApproverUserId: true, transactionId: true,
          accountId: true, scale: true, feeMinor: true,
        },
      });
      if (!["PENDING", "IN_REVIEW"].includes(w.status)) {
        throw new AdminError("conflict", `This withdrawal is ${w.status} and can no longer be decided.`);
      }

      if (outcome === "REJECT") {
        if (!reason?.trim()) throw new AdminError("invalid", "A rejection needs a reason the client will see.");

        // CLAIM the row before compensating it.
        //
        // The status read above and the write below are separate statements, and
        // Postgres runs these transactions at Read Committed — two operators
        // rejecting the same payout could both pass the read and both post a
        // reversal, crediting the client twice for one withdrawal. Conditioning
        // the update on the status makes the transition itself the lock: the
        // second one matches zero rows and is refused.
        const claimed = await tx.withdrawal.updateMany({
          where: { id: w.id, status: { in: ["PENDING", "IN_REVIEW"] } },
          data: { status: "REJECTED" },
        });
        if (claimed.count === 0) {
          throw new AdminError("conflict", "This withdrawal was already decided by someone else.");
        }
        await tx.transaction.update({ where: { id: w.transactionId }, data: { status: "REJECTED" } });

        // Give the money back.
        //
        // submitWithdrawal debits the ledger the moment the request is raised,
        // so the funds have already left the derived balance. Rejecting used to
        // change three statuses and stop, which destroyed the client's money:
        // the debit stayed and nothing ever offset it.
        //
        // The ledger is append-only, so this is a NEW compensating leg rather
        // than an edit — the original debit stays on the statement beside its
        // reversal. Same kinds as the original legs, so every aggregate built on
        // them (the withdrawals-per-day metric, lifetime totals) nets to zero
        // for a payout that never happened.
        await tx.ledgerEntry.create({
          data: {
            accountId: w.accountId, amountMinor: w.amountMinor,
            currency: w.currency, scale: w.scale,
            kind: "WITHDRAWAL", transactionId: w.transactionId,
            memo: `Reversal — withdrawal rejected: ${reason.trim()}`,
          },
        });
        if (w.feeMinor > 0n) {
          await tx.ledgerEntry.create({
            data: {
              accountId: w.accountId, amountMinor: w.feeMinor,
              currency: w.currency, scale: w.scale,
              kind: "FEE", transactionId: w.transactionId,
              memo: "Reversal — withdrawal rejected, fee returned",
            },
          });
        }
        await tx.notification.create({
          data: {
            userId: w.userId, channel: "FUNDING", title: "Withdrawal rejected",
            body: `${reason.trim()} The amount and any fee have been returned to your account.`,
            actionUrl: "/app/funding/history",
          },
        });
        await auditIn(tx, {
          actorUserId: staff.id, action: "withdrawal.rejected",
          entityType: "Withdrawal", entityId: w.id,
          after: { reason: reason.trim(), reversedMinor: (w.amountMinor + w.feeMinor).toString() }, ip,
        });
        message = "Withdrawal rejected.";
        return;
      }

      // Four-eyes: above the threshold, two DIFFERENT approvers, and the second
      // needs its own permission. An admin cannot approve twice.
      //
      // The decision itself lives in lib/admin/four-eyes.ts so a check can
      // import it. It used to be inline here, and the check that certified it
      // was a hand-retyped copy that caught none of four mutations.
      const decision = fourEyesDecision({
        amountMinor: w.amountMinor,
        approvedByUserId: w.approvedByUserId,
        actorId: staff.id,
        canSecondApprove: staff.permissions.has("withdrawals.second_approve"),
      });
      if (decision === "refused_same_person") {
        throw new AdminError("conflict", "You gave the first approval — the second must come from someone else.");
      }
      if (decision === "refused_no_permission") {
        // Built from the catalogue, exactly as requirePermission does. Replacing
        // that call with a boolean let me hardcode a label — "Release an approved
        // withdrawal" — that exists nowhere in PERMISSIONS, so the sentence told
        // an operator to ask for a capability with no name.
        throw new AdminError(
          "forbidden",
          `Your role does not include "${PERMISSIONS["withdrawals.second_approve"]}".`,
        );
      }

      const needsSecond = w.amountMinor >= FOUR_EYES_THRESHOLD_MINOR;
      if (decision === "first_approval") {
        await tx.withdrawal.update({
          where: { id: w.id },
          data: { approvedByUserId: staff.id, approvedAt: new Date(), status: "IN_REVIEW" },
        });
        await auditIn(tx, {
          actorUserId: staff.id, action: "withdrawal.first_approval",
          entityType: "Withdrawal", entityId: w.id, ip,
        });
        message = "First approval recorded. A second approver is required to release this payout.";
        return;
      }
      if (needsSecond) {
        await tx.withdrawal.update({
          where: { id: w.id },
          data: { secondApproverUserId: staff.id, secondApprovedAt: new Date(), status: "BROADCAST", sentAt: new Date() },
        });
      } else {
        await tx.withdrawal.update({
          where: { id: w.id },
          data: { approvedByUserId: staff.id, approvedAt: new Date(), status: "BROADCAST", sentAt: new Date() },
        });
      }
      await tx.transaction.update({ where: { id: w.transactionId }, data: { status: "BROADCAST" } });
      await tx.notification.create({
        data: { userId: w.userId, channel: "FUNDING", title: "Withdrawal on its way", body: "Your withdrawal has been released to the network." },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "withdrawal.released",
        entityType: "Withdrawal", entityId: w.id, ip,
      });
      message = "Withdrawal released.";
    });

    revalidatePath("/admin/funding", "layout");
    return { ok: true, message };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── leverage ──────────────────────────────────── */

export async function decideLeverage(requestId: string, outcome: "APPROVE" | "REJECT", reason?: string): Promise<ActionResult> {
  try {
    const staff = await requirePermission("accounts.leverage");
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const r = await tx.leverageRequest.findUniqueOrThrow({
        where: { id: requestId },
        select: { id: true, status: true, accountId: true, userId: true, requestedLeverage: true, originalLeverage: true },
      });
      if (!["PENDING", "IN_REVIEW"].includes(r.status)) {
        throw new AdminError("conflict", `This request is ${r.status} and can no longer be decided.`);
      }
      if (outcome === "REJECT" && !reason?.trim()) {
        throw new AdminError("invalid", "A rejection needs a reason the client will see.");
      }

      await tx.leverageRequest.update({
        where: { id: r.id },
        data: { status: outcome === "APPROVE" ? "COMPLETED" : "REJECTED", processedAt: new Date(), reason: reason?.trim() || undefined },
      });
      if (outcome === "APPROVE") {
        await tx.tradingAccount.update({ where: { id: r.accountId }, data: { leverage: r.requestedLeverage } });
      }
      await tx.notification.create({
        data: {
          userId: r.userId, channel: "TRADING",
          title: outcome === "APPROVE" ? "Leverage updated" : "Leverage request declined",
          body: outcome === "APPROVE"
            ? `Your account now runs at 1:${r.requestedLeverage}.`
            : reason!.trim(),
        },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: `leverage.${outcome.toLowerCase()}`,
        entityType: "LeverageRequest", entityId: r.id,
        before: { leverage: r.originalLeverage }, after: { leverage: r.requestedLeverage, outcome }, ip,
      });
    });

    revalidatePath("/admin/funding", "layout");
    return { ok: true, message: outcome === "APPROVE" ? "Leverage updated." : "Request declined." };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── points ────────────────────────────────────── */

const adjust = z.object({
  userId: z.string().min(1),
  delta: z.coerce.bigint().refine((v) => v !== 0n, "A zero adjustment changes nothing"),
  note: z.string().min(3, "Say why — the client and the audit trail both see this").max(200),
});

export async function adjustPoints(input: { userId: string; delta: string; note: string }): Promise<ActionResult> {
  const parsed = adjust.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid adjustment." };

  try {
    const staff = await requirePermission("points.adjust");
    const ip = await requestIp();
    const { userId, delta, note } = parsed.data;

    await db.$transaction(async (tx) => {
      // The ledger must never go negative: check the derived balance first.
      if (delta < 0n) {
        const sum = await tx.pointsEntry.aggregate({ where: { userId }, _sum: { delta: true } });
        if ((sum._sum.delta ?? 0n) + delta < 0n) {
          throw new AdminError("conflict", "That debit would take the balance below zero.");
        }
      }
      await tx.pointsEntry.create({
        data: { userId, delta, reason: "ADJUSTMENT", sourceRef: `staff:${staff.id}` },
      });
      await tx.notification.create({
        data: {
          userId, channel: "REWARD",
          title: delta > 0n ? "Points credited" : "Points adjusted",
          body: note,
        },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "points.adjusted",
        entityType: "User", entityId: userId,
        after: { delta: delta.toString(), note }, ip,
      });
    });

    revalidatePath("/admin/users", "layout");
    return { ok: true, message: "Points adjusted." };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── support ───────────────────────────────────── */

export async function replyToTicket(ticketId: string, body: string, close: boolean): Promise<ActionResult> {
  if (!body.trim() && !close) return { ok: false, error: "Write a reply first." };
  try {
    const staff = await requirePermission("support.reply");
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const t = await tx.supportTicket.findUniqueOrThrow({
        where: { id: ticketId }, select: { id: true, userId: true, status: true, reference: true },
      });
      if (body.trim()) {
        await tx.supportMessage.create({
          data: { ticketId, body: body.trim(), isStaff: true, authorUserId: staff.id },
        });
      }
      await tx.supportTicket.update({
        where: { id: ticketId },
        data: close ? { status: "RESOLVED", closedAt: new Date() } : { status: "IN_PROGRESS" },
      });
      await tx.notification.create({
        data: {
          userId: t.userId, channel: "SYSTEM",
          title: close ? `Ticket ${t.reference} resolved` : `Reply on ${t.reference}`,
          body: body.trim() || "Your ticket has been resolved.",
          actionUrl: "/app/support",
        },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: close ? "ticket.resolved" : "ticket.replied",
        entityType: "SupportTicket", entityId: ticketId, ip,
      });
    });

    revalidatePath("/admin/support", "layout");
    return { ok: true, message: close ? "Ticket resolved." : "Reply sent." };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── roles ─────────────────────────────────────── */

export async function setUserRole(userId: string, roleKey: string, grant: boolean): Promise<ActionResult> {
  try {
    const staff = await requirePermission("roles.manage");
    if (userId === staff.id && roleKey === "ADMIN" && !grant) {
      return { ok: false, error: "You cannot remove your own admin role." };
    }
    if (!(roleKey in ROLE_PERMISSIONS)) return { ok: false, error: "Unknown role." };
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const role = await tx.role.findUniqueOrThrow({ where: { key: roleKey }, select: { id: true } });
      if (grant) {
        await tx.userRole.upsert({
          where: { userId_roleId: { userId, roleId: role.id } },
          create: { userId, roleId: role.id },
          update: {},
        });
      } else {
        await tx.userRole.deleteMany({ where: { userId, roleId: role.id } });
      }
      await auditIn(tx, {
        actorUserId: staff.id, action: grant ? "role.granted" : "role.revoked",
        entityType: "User", entityId: userId, after: { role: roleKey }, ip,
      });
    });

    revalidatePath("/admin/users", "layout");
    return { ok: true, message: `${roleKey} ${grant ? "granted" : "revoked"}.` };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── content ───────────────────────────────────── */

export async function setPromotionStatus(promotionId: string, status: "LIVE" | "PAUSED" | "ENDED"): Promise<ActionResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.promotion.findUniqueOrThrow({ where: { id: promotionId }, select: { status: true } });
      await tx.promotion.update({ where: { id: promotionId }, data: { status } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "promotion.status",
        entityType: "Promotion", entityId: promotionId,
        before: { status: before.status }, after: { status }, ip,
      });
    });
    revalidatePath("/admin/content", "layout");
    revalidatePath("/app/promotions");
    return { ok: true, message: `Promotion is now ${status.toLowerCase()}.` };
  } catch (e) { return fail(e); }
}

export async function setRewardStatus(rewardId: string, status: "ACTIVE" | "ARCHIVED"): Promise<ActionResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.reward.findUniqueOrThrow({ where: { id: rewardId }, select: { status: true } });
      await tx.reward.update({ where: { id: rewardId }, data: { status } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "reward.status",
        entityType: "Reward", entityId: rewardId,
        before: { status: before.status }, after: { status }, ip,
      });
    });
    revalidatePath("/admin/content", "layout");
    revalidatePath("/app/rewards");
    return { ok: true, message: `Reward ${status === "ACTIVE" ? "activated" : "archived"}.` };
  } catch (e) { return fail(e); }
}
