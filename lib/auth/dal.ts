import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { liveMarks, MARKABLE_SELECT } from "@/lib/trading/live-marks";
import { markKey } from "@/lib/trading/mark";
import { readSession, type ActiveSession } from "./session";

/**
 * The data access layer. Every read of user-scoped data goes through here, and
 * every function starts by establishing WHO is asking.
 *
 * `cache()` memoises per render pass, so a layout, a page and three components
 * asking for the current user in one request produce one query, not five.
 */

export const getSession = cache(async (): Promise<ActiveSession | null> => readSession());

/** Redirects to sign-in when there is no valid session. Use in layouts and pages. */
export const requireSession = cache(async (): Promise<ActiveSession> => {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session;
});

/**
 * A DTO, not the row. The User record carries `passwordHash`; returning the
 * whole entity to a component is how that ends up serialised into a payload.
 */
export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  status: string;
  locale: string;
  /** IANA zone the client chose in settings. Timestamps are rendered in it. */
  timezone: string;
  kycStatus: "incomplete" | "in-review" | "approved" | "action-required";
  kycLevel: string;
  points: number;
  unreadNotifications: number;
  roles: string[];
};

const KYC_STATUS_MAP: Record<string, CurrentUser["kycStatus"]> = {
  NOT_STARTED: "incomplete",
  IN_PROGRESS: "incomplete",
  IN_REVIEW: "in-review",
  APPROVED: "approved",
  ACTION_REQUIRED: "action-required",
  REJECTED: "action-required",
  EXPIRED: "incomplete",
  SUPERSEDED: "incomplete",
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await getSession();
  if (!session) return null;

  const user = await db.user.findUnique({
    where: { id: session.userId },
    // Explicit column list. Never `select: undefined` on a table holding a hash.
    select: {
      id: true,
      email: true,
      status: true,
      locale: true,
      timezone: true,
      profile: { select: { givenName: true, familyName: true, displayName: true } },
      roles: { select: { role: { select: { key: true } } } },
      kycCases: {
        orderBy: { cycle: "desc" },
        take: 1,
        select: { status: true, level: true },
      },
      _count: { select: { notifications: { where: { readAt: null } } } },
    },
  });
  if (!user) return null;

  const points = await db.pointsEntry.aggregate({
    where: { userId: user.id },
    _sum: { delta: true },
  });

  const kyc = user.kycCases[0];
  const name =
    user.profile?.displayName ??
    [user.profile?.givenName, user.profile?.familyName].filter(Boolean).join(" ") ??
    user.email;

  return {
    id: user.id,
    email: user.email,
    name: name || user.email,
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
    kycStatus: kyc ? (KYC_STATUS_MAP[kyc.status] ?? "incomplete") : "incomplete",
    kycLevel: kyc?.level ?? "NONE",
    points: Number(points._sum.delta ?? 0n),
    unreadNotifications: user._count.notifications,
    roles: user.roles.map((r) => r.role.key),
  };
});

export const requireUser = cache(async (): Promise<CurrentUser> => {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return user;
});

/** Thrown by the funding guard so a caller can render the gate rather than a 500. */
export class GateError extends Error {
  readonly code: "KYC_REQUIRED";
  constructor(public readonly kycStatus: CurrentUser["kycStatus"]) {
    super("Verification is required before funding.");
    this.code = "KYC_REQUIRED";
    this.name = "GateError";
  }
}

/**
 * THE funding gate. Every funding mutation calls this first, and the UI gate is
 * a consequence of it — never a substitute. A client that skips the page and
 * posts straight to the action still lands here.
 */
export const requireFundingEligible = cache(async (): Promise<CurrentUser> => {
  const user = await requireUser();
  if (user.kycStatus !== "approved") throw new GateError(user.kycStatus);
  return user;
});

/** Coarse role check. Permissions live on Role, so this stays a lookup, not an enum. */
export async function requireRole(...allowed: string[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!allowed.some((r) => user.roles.includes(r))) redirect("/app");
  return user;
}

/** Accounts the signed-in user actually owns. Never trust an id from a URL. */
export const getOwnedAccounts = cache(async () => {
  const session = await requireSession();
  return db.tradingAccount.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, number: true, nickname: true, kind: true, status: true,
      currency: true, leverage: true, balanceMinor: true, scale: true,
      platform: { select: { kind: true, label: true } },
    },
  });
});

/** Scoped by owner, so an account id in a URL cannot address someone else's row. */
export const getOwnedAccount = cache(async (accountId: string) => {
  const session = await requireSession();
  return db.tradingAccount.findFirst({
    where: { id: accountId, userId: session.userId },
    select: {
      id: true, number: true, nickname: true, kind: true, status: true,
      currency: true, leverage: true, balanceMinor: true, scale: true,
      platform: { select: { kind: true, label: true } },
    },
  });
});

export type KycStepView = {
  key: string;
  label: string;
  status: "PENDING" | "CURRENT" | "COMPLETE" | "ACTION_REQUIRED";
};

/** The user's current KYC case and its steps. Drives every verification surface. */
export const getKycCase = cache(async () => {
  const session = await requireSession();
  const kycCase = await db.kycCase.findFirst({
    where: { userId: session.userId },
    orderBy: { cycle: "desc" },
    select: {
      id: true, status: true, level: true, cycle: true, submittedAt: true, decidedAt: true,
      steps: { orderBy: { ordinal: "asc" }, select: { key: true, label: true, status: true } },
    },
  });
  if (!kycCase) return null;
  return {
    ...kycCase,
    steps: kycCase.steps as KycStepView[],
    done: kycCase.steps.filter((s) => s.status === "COMPLETE").length,
    total: kycCase.steps.length,
    next: kycCase.steps.find((s) => s.status === "CURRENT" || s.status === "ACTION_REQUIRED") ?? null,
  };
});

/** Portfolio totals derived from the append-only ledger, not from a mutable column. */
export const getPortfolio = cache(async () => {
  const session = await requireSession();

  const accounts = await db.tradingAccount.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, number: true, nickname: true, kind: true, status: true,
      currency: true, leverage: true, scale: true,
      platform: { select: { kind: true } },
      ledgerEntries: { select: { amountMinor: true, kind: true } },
      positions: {
        where: { closedAt: null },
        // The asset class comes along so exposure can be derived rather than
        // fixtured. It costs one join on data already being read.
        select: {
          ...MARKABLE_SELECT,
          unrealisedPnlMinor: true, marginMinor: true,
          instrument: { select: { ...MARKABLE_SELECT.instrument.select, assetClass: true } },
        },
      },
    },
  });

  // Floating P&L is marked to the LIVE quote. The stored column is only the
  // mark at the last fill; it is the fallback for a symbol whose venue did not
  // answer this request, never the primary source.
  const marks = await liveMarks(
    accounts.flatMap((a) => a.positions.map((p) => ({ ...p, accountScale: a.scale }))),
  );
  const markOf = (p: { id: string; netVolumeMinor: bigint; unrealisedPnlMinor: bigint }) =>
    marks.get(markKey(p.id, p.netVolumeMinor)) ?? p.unrealisedPnlMinor;

  const rows = accounts.map((a) => {
    // Balance is the SUM of the entries. The cached column is never trusted here.
    const balanceMinor = a.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n);
    const floatingMinor = a.positions.reduce((n, p) => n + markOf(p), 0n);
    const usedMarginMinor = a.positions.reduce((n, p) => n + p.marginMinor, 0n);
    const equityMinor = balanceMinor + floatingMinor;
    const realisedMinor = a.ledgerEntries
      .filter((e) => e.kind === "PNL")
      .reduce((n, e) => n + e.amountMinor, 0n);

    return {
      id: a.id,
      number: a.number,
      nickname: a.nickname,
      kind: a.kind,
      status: a.status,
      currency: a.currency,
      leverage: a.leverage,
      scale: a.scale,
      platform: a.platform.kind,
      balanceMinor,
      equityMinor,
      floatingMinor,
      usedMarginMinor,
      freeMarginMinor: equityMinor - usedMarginMinor,
      totalPnlMinor: realisedMinor + floatingMinor,
      openPositions: a.positions.length,
    };
  });

  /**
   * Headline totals cover LIVE accounts only.
   *
   * Demo capital is a real ledger credit — openAccount writes 10,000.00 to a new
   * demo account — so folding it in told a client that invented money was part
   * of their balance, equity and free margin. The mutation layer already refuses
   * to let it become a payout or reach a live account; the aggregate was
   * announcing it as theirs anyway.
   *
   * The per-account `accounts` array stays unfiltered: those cards each carry a
   * demo badge, so they can show everything without misleading anyone.
   */
  const liveRows = rows.filter((r) => r.kind !== "DEMO");
  const sum = (pick: (r: (typeof rows)[number]) => bigint) => liveRows.reduce((n, r) => n + pick(r), 0n);

  // Used margin grouped by the instrument's asset class, largest first. This
  // was a hardcoded five-slice fixture shown under a heading that claimed it was
  // the signed-in client's own exposure.
  const byClass = new Map<string, bigint>();
  for (const a of accounts) {
    // Demo margin must not enter a donut captioned as the client's exposure.
    if (a.kind === "DEMO") continue;
    for (const p of a.positions) {
      byClass.set(p.instrument.assetClass, (byClass.get(p.instrument.assetClass) ?? 0n) + p.marginMinor);
    }
  }
  const exposureByClass = [...byClass.entries()]
    .sort((x, y) => (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0))
    .map(([assetClass, marginMinor]) => ({ assetClass, marginMinor }));

  return {
    accounts: rows,
    totals: {
      balanceMinor: sum((r) => r.balanceMinor),
      equityMinor: sum((r) => r.equityMinor),
      floatingMinor: sum((r) => r.floatingMinor),
      usedMarginMinor: sum((r) => r.usedMarginMinor),
      freeMarginMinor: sum((r) => r.freeMarginMinor),
      totalPnlMinor: sum((r) => r.totalPnlMinor),
      openPositions: liveRows.reduce((n, r) => n + r.openPositions, 0),
      exposureByClass,
      /** How many demo accounts these totals leave out, so the UI can say so. */
      demoCount: rows.length - liveRows.length,
      /**
       * The currency these totals are actually in, or null when the accounts
       * disagree. Summing minor units across currencies applies an implied 1:1
       * rate; callers must not label such a total with a currency, and nothing
       * here invents one.
       */
      currency: (() => {
        const set = new Set(liveRows.map((r) => r.currency));
        return set.size === 1 ? [...set][0] : null;
      })(),
      accountCount: liveRows.length,
    },
  };
});

/** Recent activity, newest first, from the real transaction and notification tables. */
export const getRecentActivity = cache(async (limit = 6) => {
  const session = await requireSession();
  const [transactions, notifications] = await Promise.all([
    db.transaction.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, reference: true, kind: true, status: true, createdAt: true },
    }),
    db.notification.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { id: true, channel: true, title: true, body: true, createdAt: true, readAt: true },
    }),
  ]);
  return { transactions, notifications };
});
