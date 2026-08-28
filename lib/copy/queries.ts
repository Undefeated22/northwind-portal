import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";
import { qualityScore, recoveryRatioBps } from "./risk";

/**
 * Provider discovery.
 *
 * Sorting defaults to risk-adjusted quality rather than raw return, because
 * ranking a marketplace on return alone puts the most dangerous strategy on top
 * of the page — which is exactly what the reference did.
 */

export type ProviderCard = {
  id: string;
  slug: string;
  displayName: string;
  bio: string | null;
  feeBps: number;
  followerCount: number;
  daysActive: number;
  currency: string;
  scale: number;
  equityMinor: bigint;
  floatingPnlMinor: bigint;
  returnBps: number;
  maxDrawdownBps: number;
  riskScore: number;
  consistencyBps: number;
  winRateBps: number;
  tradeCount: number;
  quality: number;
  recoveryBps: number;
  equityCurve: number[];
  equityCurveAt: number[];
};

export type ProviderSort = "quality" | "return" | "risk" | "drawdown" | "followers" | "newest";
export type RiskFilter = "all" | "low" | "moderate" | "high" | "extreme";

const DAY = 86_400_000;
const NOW = () => new Date();

function toCard(p: {
  id: string; slug: string; displayName: string; bio: string | null; feeBps: number;
  followerCount: number; startedAt: Date | null; currency: string; scale: number;
  performance: { equityMinor: bigint; floatingPnlMinor: bigint; returnBps: number; maxDrawdownBps: number;
                 riskScore: number; consistencyBps: number; winRateBps: number; tradeCount: number; asOf: Date }[];
}): ProviderCard | null {
  // Newest row first from the query; the rest form the sparkline.
  const latest = p.performance[0];
  if (!latest) return null;

  const ordered = [...p.performance].sort((a, b) => a.asOf.getTime() - b.asOf.getTime());
  const curve = ordered.map((r) => Number(r.equityMinor) / 10 ** p.scale);
  // Real observation dates, so the page never reads a clock during render.
  const curveAt = ordered.map((r) => r.asOf.getTime());

  return {
    id: p.id,
    slug: p.slug,
    displayName: p.displayName,
    bio: p.bio,
    feeBps: p.feeBps,
    followerCount: p.followerCount,
    daysActive: p.startedAt ? Math.max(1, Math.round((NOW().getTime() - p.startedAt.getTime()) / DAY)) : 0,
    currency: p.currency,
    scale: p.scale,
    equityMinor: latest.equityMinor,
    floatingPnlMinor: latest.floatingPnlMinor,
    returnBps: latest.returnBps,
    maxDrawdownBps: latest.maxDrawdownBps,
    riskScore: latest.riskScore,
    consistencyBps: latest.consistencyBps,
    winRateBps: latest.winRateBps,
    tradeCount: latest.tradeCount,
    quality: qualityScore(latest),
    recoveryBps: recoveryRatioBps(latest.returnBps, latest.maxDrawdownBps),
    equityCurve: curve,
    equityCurveAt: curveAt,
  };
}

export const listProviders = cache(async (opts: {
  search?: string;
  sort?: ProviderSort;
  risk?: RiskFilter;
} = {}): Promise<ProviderCard[]> => {
  await requireSession();

  const rows = await db.copyProvider.findMany({
    where: {
      status: "ACTIVE",
      ...(opts.search ? { displayName: { contains: opts.search, mode: "insensitive" as const } } : {}),
    },
    select: {
      id: true, slug: true, displayName: true, bio: true, feeBps: true,
      followerCount: true, startedAt: true, currency: true, scale: true,
      performance: {
        orderBy: { asOf: "desc" },
        take: 90,
        select: {
          equityMinor: true, floatingPnlMinor: true, returnBps: true, maxDrawdownBps: true,
          riskScore: true, consistencyBps: true, winRateBps: true, tradeCount: true, asOf: true,
        },
      },
    },
  });

  let cards = rows.map(toCard).filter((c): c is ProviderCard => c !== null);

  if (opts.risk && opts.risk !== "all") {
    const bands: Record<Exclude<RiskFilter, "all">, [number, number]> = {
      low: [0, 24], moderate: [25, 49], high: [50, 74], extreme: [75, 100],
    };
    const [lo, hi] = bands[opts.risk];
    cards = cards.filter((c) => c.riskScore >= lo && c.riskScore <= hi);
  }

  const sorters: Record<ProviderSort, (a: ProviderCard, b: ProviderCard) => number> = {
    quality: (a, b) => b.quality - a.quality,
    return: (a, b) => b.returnBps - a.returnBps,
    // ascending: the least risky first, which is what "sort by risk" should mean
    risk: (a, b) => a.riskScore - b.riskScore,
    drawdown: (a, b) => a.maxDrawdownBps - b.maxDrawdownBps,
    followers: (a, b) => b.followerCount - a.followerCount,
    newest: (a, b) => a.daysActive - b.daysActive,
  };

  return cards.sort(sorters[opts.sort ?? "quality"]);
});

export const getProvider = cache(async (slug: string) => {
  await requireSession();

  const p = await db.copyProvider.findUnique({
    where: { slug },
    select: {
      id: true, slug: true, displayName: true, bio: true, feeBps: true, status: true,
      followerCount: true, startedAt: true, currency: true, scale: true,
      minAllocationMinor: true,
      performance: {
        orderBy: { asOf: "desc" },
        take: 90,
        select: {
          equityMinor: true, floatingPnlMinor: true, returnBps: true, maxDrawdownBps: true,
          riskScore: true, consistencyBps: true, winRateBps: true, tradeCount: true, asOf: true,
        },
      },
    },
  });
  if (!p) return null;

  const card = toCard(p);
  if (!card) return null;

  // Monthly buckets, computed from the same rows the curve uses.
  const byMonth = new Map<string, { first: number; last: number }>();
  for (const row of [...p.performance].sort((a, b) => a.asOf.getTime() - b.asOf.getTime())) {
    const key = row.asOf.toISOString().slice(0, 7);
    const equity = Number(row.equityMinor) / 10 ** p.scale;
    const bucket = byMonth.get(key);
    if (bucket) bucket.last = equity;
    else byMonth.set(key, { first: equity, last: equity });
  }
  const monthly = [...byMonth.entries()].map(([month, { first, last }]) => ({
    month,
    returnBps: Math.round(((last - first) / (first || 1)) * 10_000),
  }));

  // Peak-to-trough at every point. Computed here, not while rendering.
  const drawdown: { t: number; v: number }[] = [];
  let peak = card.equityCurve[0] ?? 0;
  for (const [i, v] of card.equityCurve.entries()) {
    if (v > peak) peak = v;
    drawdown.push({ t: card.equityCurveAt[i], v: peak > 0 ? -((peak - v) / peak) * 100 : 0 });
  }

  return { ...card, minAllocationMinor: p.minAllocationMinor, monthly, drawdown };
});

/** Strategies the signed-in user copies. Scoped by owner, never by provider id. */
export const getFollowing = cache(async () => {
  const { userId } = await requireSession();

  const rows = await db.copyFollower.findMany({
    where: { userId },
    orderBy: { startedAt: "desc" },
    select: {
      id: true, status: true, allocationMode: true, startedAt: true,
      maxDrawdownStopBps: true,
      account: { select: { number: true, nickname: true } },
      provider: {
        select: {
          slug: true, displayName: true, feeBps: true, currency: true, scale: true,
          performance: {
            orderBy: { asOf: "desc" }, take: 1,
            select: { returnBps: true, maxDrawdownBps: true, riskScore: true, equityMinor: true },
          },
        },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    allocationMode: r.allocationMode,
    startedAt: r.startedAt,
    maxDrawdownStopBps: r.maxDrawdownStopBps,
    accountNumber: r.account.number,
    accountNickname: r.account.nickname,
    slug: r.provider.slug,
    displayName: r.provider.displayName,
    feeBps: r.provider.feeBps,
    returnBps: r.provider.performance[0]?.returnBps ?? 0,
    maxDrawdownBps: r.provider.performance[0]?.maxDrawdownBps ?? 0,
    riskScore: r.provider.performance[0]?.riskScore ?? 0,
  }));
});

/** Slugs the user already follows — so Discover can say so on the card. */
export const getFollowedSlugs = cache(async (): Promise<Set<string>> => {
  const { userId } = await requireSession();
  const rows = await db.copyFollower.findMany({
    where: { userId, status: "ACTIVE" },
    select: { provider: { select: { slug: true } } },
  });
  return new Set(rows.map((r) => r.provider.slug));
});
