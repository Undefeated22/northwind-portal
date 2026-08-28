import "server-only";
import { cache } from "react";
import { redirect, notFound } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth/dal";
import { PERMISSIONS, ADMIN_ROLES, type PermissionKey } from "./permissions";

/**
 * The back-office data-access layer.
 *
 * Separate from the client DAL on purpose: client reads are scoped to the
 * signed-in user, and these are deliberately NOT — which is exactly why every
 * one of them has to establish a staff identity and a permission first.
 */

export type StaffUser = {
  id: string;
  email: string;
  name: string;
  employeeRef: string | null;
  roles: string[];
  permissions: Set<PermissionKey>;
};

export const getStaff = cache(async (): Promise<StaffUser | null> => {
  const session = await getSession();
  if (!session) return null;

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true, email: true, status: true,
      profile: { select: { displayName: true, givenName: true, familyName: true } },
      adminUser: { select: { employeeRef: true } },
      roles: {
        select: {
          role: {
            select: {
              key: true,
              permissions: { select: { permission: { select: { key: true } } } },
            },
          },
        },
      },
    },
  });
  if (!user || user.status !== "ACTIVE") return null;

  const roles = user.roles.map((r) => r.role.key);
  if (!roles.some((r) => (ADMIN_ROLES as readonly string[]).includes(r))) return null;

  const permissions = new Set<PermissionKey>();
  for (const r of user.roles) {
    for (const p of r.role.permissions) {
      if (p.permission.key in PERMISSIONS) permissions.add(p.permission.key as PermissionKey);
    }
  }

  return {
    id: user.id,
    email: user.email,
    name: user.profile?.displayName
      ?? [user.profile?.givenName, user.profile?.familyName].filter(Boolean).join(" ")
      ?? user.email,
    employeeRef: user.adminUser?.employeeRef ?? null,
    roles,
    permissions,
  };
});

/** Gate for the whole /admin tree. A client lands on 404, not a login prompt. */
export const requireStaff = cache(async (): Promise<StaffUser> => {
  const staff = await getStaff();
  // 404 rather than 403: the back-office does not confirm its own existence to
  // someone who has no business there.
  if (!staff) notFound();
  return staff;
});

/** Gate for one capability. Every mutation calls this before it touches a row. */
export async function requirePermission(permission: PermissionKey): Promise<StaffUser> {
  const staff = await requireStaff();
  if (!staff.permissions.has(permission)) {
    throw new AdminError("forbidden", `Your role does not include "${PERMISSIONS[permission]}".`);
  }
  return staff;
}

/**
 * The READ-side permission check.
 *
 * `requirePermission` throws, which is right inside a Server Action (the action
 * catches it and returns a message). In a Server Component a throw becomes a
 * 500, and "you do not have this permission" is not a server fault — so pages
 * use this instead and render a refusal.
 */
export async function checkPermission(
  permission: PermissionKey,
): Promise<{ ok: true; staff: StaffUser } | { ok: false; staff: StaffUser; message: string }> {
  const staff = await requireStaff();
  return staff.permissions.has(permission)
    ? { ok: true, staff }
    : { ok: false, staff, message: PERMISSIONS[permission] };
}

export class AdminError extends Error {
  constructor(public readonly code: "forbidden" | "conflict" | "not_found" | "invalid", message: string) {
    super(message);
    this.name = "AdminError";
  }
}

/**
 * Write an audit row. Called INSIDE the transaction that makes the change, so a
 * change that cannot be audited does not commit.
 */
export async function auditIn(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  entry: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    before?: unknown;
    after?: unknown;
    ip?: string | null;
  },
) {
  await tx.auditLog.create({
    data: {
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      before: (entry.before ?? undefined) as never,
      after: (entry.after ?? undefined) as never,
      ip: entry.ip ?? null,
    },
  });
}

export async function requestIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/* ─────────────────────────────── analytics ─────────────────────────────── */

const DAY = 86_400_000;

export const getOverview = cache(async () => {
  await requirePermission("analytics.read");
  const now = new Date();
  const since = (d: number) => new Date(now.getTime() - d * DAY);

  const [
    users, activeUsers, newUsers30,
    kycPending, kycApproved,
    accounts, liveAccounts,
    withdrawalsPending, depositsTotal, withdrawalsTotal,
    openTickets, providers, followers, competitionEntrants, redemptions,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { status: "ACTIVE" } }),
    db.user.count({ where: { createdAt: { gte: since(30) } } }),
    db.kycCase.count({ where: { status: { in: ["IN_REVIEW", "ACTION_REQUIRED"] } } }),
    db.kycCase.count({ where: { status: "APPROVED" } }),
    db.tradingAccount.count(),
    db.tradingAccount.count({ where: { kind: "LIVE" } }),
    db.withdrawal.count({ where: { status: { in: ["PENDING", "IN_REVIEW"] } } }),
    db.ledgerEntry.aggregate({ where: { kind: "DEPOSIT" }, _sum: { amountMinor: true } }),
    db.ledgerEntry.aggregate({ where: { kind: "WITHDRAWAL" }, _sum: { amountMinor: true } }),
    db.supportTicket.count({ where: { closedAt: null } }),
    db.copyProvider.count({ where: { status: "ACTIVE" } }),
    db.copyFollower.count({ where: { status: "ACTIVE" } }),
    db.competitionParticipant.count(),
    db.rewardRedemption.count(),
  ]);

  const kycTotal = await db.kycCase.count();

  return {
    users, activeUsers, newUsers30,
    kycPending, kycApproved, kycTotal,
    kycCompletionBps: kycTotal ? Math.round((kycApproved / kycTotal) * 10_000) : 0,
    accounts, liveAccounts,
    withdrawalsPending,
    depositsMinor: depositsTotal._sum.amountMinor ?? 0n,
    withdrawalsMinor: withdrawalsTotal._sum.amountMinor ?? 0n,
    openTickets, providers, followers, competitionEntrants, redemptions,
  };
});

/** Registrations per day, for the trend on the dashboard. */
export const getSignupTrend = cache(async (days = 30) => {
  await requirePermission("analytics.read");
  const from = new Date(Date.now() - days * DAY);
  const rows = await db.user.findMany({
    where: { createdAt: { gte: from } },
    select: { createdAt: true },
    orderBy: { createdAt: "asc" },
  });

  const buckets = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    buckets.set(new Date(from.getTime() + i * DAY).toISOString().slice(0, 10), 0);
  }
  for (const r of rows) {
    const key = r.createdAt.toISOString().slice(0, 10);
    if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  return [...buckets.entries()].map(([date, count]) => ({ date, count }));
});
