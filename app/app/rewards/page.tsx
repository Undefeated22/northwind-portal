import type { Metadata } from "next";
import { Gift, Clock, TrendingUp, TrendingDown } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { PageHeader, Section } from "@/components/ui/page";
import { StatTile } from "@/components/data/figures";
import { Badge } from "@/components/ui/badge";
import { RedeemButton } from "@/components/domain/engagement-buttons";
import { EmptyState } from "@/components/ui/states";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Rewards" };

const REASON_LABEL: Record<string, string> = {
  EARNED_DEPOSIT: "Deposit",
  EARNED_TRADE: "Trading volume",
  EARNED_PROMOTION: "Promotion",
  REDEEMED: "Redeemed",
  EXPIRED: "Expired",
  ADJUSTMENT: "Adjustment",
};

const KIND_LABEL: Record<string, string> = {
  PROMO: "Promotion",
  DEPOSIT_GIFT: "Deposit gift",
  CASHBACK: "Cashback",
  MERCHANDISE: "Merchandise",
  EXPERIENCE: "Experience",
  COUPON: "Coupon",
};

/**
 * Points expiring inside `days`. The clock is read here rather than in the
 * component body — calling `Date.now()` during render is impure, and this file
 * is a Server Component.
 */
function expiringWithin(entries: { delta: bigint; expiresAt: Date | null }[], days: number): bigint {
  const cutoff = new Date(Date.now() + days * 86_400_000);
  return entries
    .filter((e) => e.delta > 0n && e.expiresAt && e.expiresAt < cutoff)
    .reduce((n, e) => n + e.delta, 0n);
}

export default async function RewardsPage() {
  const user = await requireUser();

  const [entries, rewards, redemptions, categories] = await Promise.all([
    db.pointsEntry.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, delta: true, reason: true, expiresAt: true, createdAt: true },
    }),
    db.reward.findMany({
      where: { status: { in: ["ACTIVE", "OUT_OF_STOCK"] } },
      orderBy: [{ pointsCost: "asc" }],
      select: {
        id: true, title: true, slug: true, description: true, kind: true,
        pointsCost: true, stock: true, status: true,
        category: { select: { name: true, slug: true } },
      },
    }),
    db.rewardRedemption.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, pointsSpent: true, status: true, createdAt: true, reward: { select: { title: true } } },
    }),
    db.rewardCategory.findMany({ orderBy: { ordinal: "asc" }, select: { name: true, slug: true } }),
  ]);

  // Balance is the SUM of the ledger, never a stored column.
  const balance = entries.reduce((n, e) => n + e.delta, 0n);
  const earned = entries.filter((e) => e.delta > 0n).reduce((n, e) => n + e.delta, 0n);
  const spent = entries.filter((e) => e.delta < 0n).reduce((n, e) => n - e.delta, 0n);
  const expiring = expiringWithin(entries, 90);

  const pts = (n: bigint) => Number(n).toLocaleString("en-US");

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Rewards"
        description="Points you have earned, what they are worth, and what you can spend them on."
      />

      {/* The reference's rewards page was a category picker and nothing else — no
          balance, no ledger, no history, no expiry. */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile label="Points balance" value={pts(balance)} caption="available to spend" emphasis />
        <StatTile label="Earned" value={pts(earned)} caption="lifetime" />
        <StatTile label="Redeemed" value={pts(spent)} caption="lifetime" />
        <StatTile
          label="Expiring soon"
          value={pts(expiring)}
          caption={expiring > 0n ? "within 90 days" : "nothing expiring"}
        />
      </div>

      <Section title="Reward catalogue" description={`${categories.length} categories · costs shown in points`}>
        {rewards.length ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rewards.map((r) => {
              const affordable = BigInt(r.pointsCost) <= balance;
              const out = r.status === "OUT_OF_STOCK" || r.stock === 0;
              return (
                <article key={r.id} className="flex flex-col rounded-[10px] border border-line bg-surface shadow-e1 p-4 gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[14.5px] font-semibold text-ink">{r.title}</h3>
                      <p className="text-[11.5px] text-ink-3 mt-0.5">{r.category.name} · {KIND_LABEL[r.kind] ?? r.kind}</p>
                    </div>
                    {out && <Badge tone="neutral">Out of stock</Badge>}
                  </div>

                  {r.description && <p className="text-[12.5px] text-ink-2 leading-relaxed">{r.description}</p>}

                  <div className="mt-auto flex items-center justify-between gap-3 pt-2 border-t border-line">
                    <div>
                      <p className={cn(
                        "text-[16px] font-semibold font-[family-name:var(--font-mono)] tabular-nums",
                        affordable && !out ? "text-ink" : "text-ink-4",
                      )}>
                        {r.pointsCost.toLocaleString("en-US")}
                      </p>
                      <p className="text-[10.5px] text-ink-3">points</p>
                    </div>
                    {/* Say WHY it is disabled rather than just greying it out. */}
                    <RedeemButton
                      rewardId={r.id}
                      disabled={!affordable || out}
                      label={out ? "Unavailable" : affordable ? "Redeem" : `Need ${(r.pointsCost - Number(balance)).toLocaleString("en-US")} more`}
                    />
                  </div>
                  {r.stock !== null && r.stock > 0 && r.stock <= 5 && (
                    <p className="text-[11.5px] text-warn">Only {r.stock} left</p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={Gift} title="No rewards available" description="New rewards are added regularly." />
          </div>
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Points ledger" description="Append-only. Your balance is the sum of these rows.">
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            {entries.length ? (
              <ul className="divide-y divide-line">
                {entries.map((e) => {
                  const up = e.delta > 0n;
                  return (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-2.5">
                      {up
                        ? <TrendingUp className="size-3.5 text-pos shrink-0" aria-hidden />
                        : <TrendingDown className="size-3.5 text-neg shrink-0" aria-hidden />}
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-ink">{REASON_LABEL[e.reason] ?? e.reason}</p>
                        <p className="text-[11.5px] text-ink-3">
                          {formatRelative(e.createdAt)}
                          {e.expiresAt && <> · expires {formatRelative(e.expiresAt)}</>}
                        </p>
                      </div>
                      <span className={cn(
                        "font-[family-name:var(--font-mono)] tabular-nums text-[13px] font-medium",
                        up ? "text-pos" : "text-neg",
                      )}>
                        {up ? "+" : "−"}{Number(up ? e.delta : -e.delta).toLocaleString("en-US")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={Clock} title="No points yet" description="Points are earned on deposits, trading volume and promotions." />
            )}
          </div>
        </Section>

        <Section title="Redemption history">
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            {redemptions.length ? (
              <ul className="divide-y divide-line">
                {redemptions.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                    <Gift className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-ink">{r.reward.title}</p>
                      <p className="text-[11.5px] text-ink-3">{formatRelative(r.createdAt)}</p>
                    </div>
                    <span className="font-[family-name:var(--font-mono)] tabular-nums text-[12.5px] text-ink-2">
                      {r.pointsSpent.toLocaleString("en-US")}
                    </span>
                    <Badge tone={r.status === "COMPLETED" ? "positive" : "warning"}>{r.status.toLowerCase()}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={Gift} title="Nothing redeemed yet" description="Rewards you claim will be listed here with their status." />
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
