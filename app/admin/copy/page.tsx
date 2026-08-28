import type { Metadata } from "next";
import Link from "next/link";
import { Copy, TriangleAlert } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { riskBand, RISK_LABEL, RISK_TONE, bpsToPct, qualityScore, drawdownWarning } from "@/lib/copy/risk";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { StatTile } from "@/components/data/figures";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Copy trading" };

export default async function AdminCopyPage() {
  const gate = await checkPermission("trading.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;

  const providers = await db.copyProvider.findMany({
    orderBy: { followerCount: "desc" },
    select: {
      id: true, slug: true, displayName: true, status: true, followerCount: true, feeBps: true,
      user: { select: { email: true } },
      performance: { orderBy: { asOf: "desc" }, take: 1,
        select: { returnBps: true, maxDrawdownBps: true, riskScore: true, consistencyBps: true, winRateBps: true } },
      _count: { select: { followers: true } },
    },
  });

  const totalFollowers = providers.reduce((n, p) => n + p._count.followers, 0);
  // Exposure concentrated in high-risk strategies is the thing a risk desk needs
  // to see, so it is a headline number rather than something to derive by eye.
  const risky = providers.filter((p) => (p.performance[0]?.riskScore ?? 0) >= 75);
  const followersOnRisky = risky.reduce((n, p) => n + p._count.followers, 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Copy trading</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Every strategy on the marketplace, ranked by followers, with the risk each one carries.
        </p>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile label="Strategies" value={String(providers.length)} caption={`${providers.filter((p) => p.status === "ACTIVE").length} active`} emphasis />
        <StatTile label="Followers" value={String(totalFollowers)} caption="active subscriptions" />
        <StatTile label="Extreme-risk strategies" value={String(risky.length)} caption="risk score 75+" />
        <StatTile label="Clients on those" value={String(followersOnRisky)} caption="exposed to extreme risk" />
      </div>

      {followersOnRisky > 0 && (
        <div className="flex gap-3 rounded-[10px] bg-warn-soft px-4 py-3">
          <TriangleAlert className="size-5 text-warn shrink-0 mt-0.5" aria-hidden />
          <p className="text-[13px] text-ink-2">
            {followersOnRisky} client subscription{followersOnRisky === 1 ? " is" : "s are"} following a strategy rated
            extreme risk. Worth a look before the drawdown does the telling.
          </p>
        </div>
      )}

      <Section title="Strategies">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          {providers.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="bg-sunken border-b border-line">
                    <th className="text-left label !text-[10px] px-3 py-2.5">Strategy</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Return</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Max drawdown</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Quality</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Risk</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Followers</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Fee</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((p) => {
                    const perf = p.performance[0];
                    const band = riskBand(perf?.riskScore ?? 0);
                    const warning = perf ? drawdownWarning(perf.maxDrawdownBps) : null;
                    return (
                      <tr key={p.id} className={cn("border-b border-line last:border-0 hover:bg-sunken/50", warning && "bg-neg-soft/30")}>
                        <td className="px-3 py-2">
                          <Link href={`/app/copy/${p.slug}`} className="text-accent hover:underline underline-offset-4">
                            {p.displayName}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-pos">
                          {perf ? bpsToPct(perf.returnBps, perf.returnBps > 100_000 ? 0 : 1) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-neg">
                          {perf ? `−${bpsToPct(perf.maxDrawdownBps, 1)}` : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                          {perf ? `${qualityScore(perf)}/100` : "—"}
                        </td>
                        <td className="px-3 py-2"><Badge tone={RISK_TONE[band]}>{RISK_LABEL[band]}</Badge></td>
                        <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{p._count.followers}</td>
                        <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">{bpsToPct(p.feeBps, 0)}</td>
                        <td className="px-3 py-2">
                          <Badge tone={p.status === "ACTIVE" ? "positive" : "neutral"}>{p.status.toLowerCase()}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Copy} title="No strategies" description="Providers will appear here once they publish." />
          )}
        </div>
      </Section>
    </div>
  );
}
