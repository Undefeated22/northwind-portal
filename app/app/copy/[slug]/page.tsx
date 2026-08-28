import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, TriangleAlert, Users, Info } from "lucide-react";
import { getProvider, getFollowedSlugs } from "@/lib/copy/queries";
import { getPortfolio } from "@/lib/auth/dal";
import { CopyControls } from "@/components/domain/copy/copy-controls";
import { riskBand, RISK_LABEL, RISK_TONE, drawdownWarning, bpsToPct } from "@/lib/copy/risk";
import { PageHeader } from "@/components/ui/page";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AreaChart } from "@/components/data/area-chart";
import { StatTile } from "@/components/data/figures";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/cn";

export async function generateMetadata({ params }: PageProps<"/app/copy/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getProvider(slug);
  return { title: p?.displayName ?? "Strategy" };
}

export default async function ProviderPage({ params }: PageProps<"/app/copy/[slug]">) {
  const { slug } = await params;
  const [provider, followed, portfolio] = await Promise.all([getProvider(slug), getFollowedSlugs(), getPortfolio()]);
  if (!provider) notFound();

  const band = riskBand(provider.riskScore);
  const warning = drawdownWarning(provider.maxDrawdownBps);
  const isFollowing = followed.has(provider.slug);

  // Both series carry real observation dates from the database, so nothing here
  // reads a clock or mutates while rendering.
  const curve = provider.equityCurve.map((v, i) => ({ t: provider.equityCurveAt[i], v }));
  const drawdown = provider.drawdown;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <LinkButton href="/app/copy/discover" variant="quiet" size="sm" className="-ml-2 mb-2">
          <ArrowLeft aria-hidden /> All strategies
        </LinkButton>
        <PageHeader
          title={provider.displayName}
          description={provider.bio ?? undefined}
          actions={
            <CopyControls
              slug={provider.slug}
              accounts={portfolio.accounts
                .filter((a) => a.kind === "LIVE")
                .map((a) => ({ id: a.id, number: a.number, nickname: a.nickname }))}
              isFollowing={isFollowing}
              extremeRisk={band === "extreme"}
              maxDrawdownPct={bpsToPct(provider.maxDrawdownBps, 1)}
            />
          }
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={RISK_TONE[band]}>{RISK_LABEL[band]} · {provider.riskScore}/100</Badge>
            <Badge tone="neutral"><Users className="size-3" aria-hidden /> {provider.followerCount.toLocaleString("en-US")} followers</Badge>
            <Badge tone="neutral">{provider.daysActive} days active</Badge>
            <Badge tone="neutral">Fee {bpsToPct(provider.feeBps, 0)}</Badge>
            <Badge tone="demo">Simulated</Badge>
          </div>
        </PageHeader>
      </div>

      {/* The warning sits above the numbers, not beneath them. */}
      {warning && (
        <div className="flex gap-3 rounded-[10px] bg-neg-soft px-4 py-3">
          <TriangleAlert className="size-5 text-neg shrink-0 mt-0.5" aria-hidden />
          <div>
            <p className="text-[13.5px] font-medium text-ink">{warning}</p>
            <p className="text-[12.5px] text-ink-2 mt-0.5">
              Copying this strategy would have exposed your capital to the same fall. Read the drawdown
              chart below before the return.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <StatTile label="Return" value={bpsToPct(provider.returnBps, 1)} caption="since inception" emphasis />
        <StatTile label="Max drawdown" value={`−${bpsToPct(provider.maxDrawdownBps, 1)}`} caption="peak to trough" />
        <StatTile
          label="Risk-adjusted"
          value={`${(provider.recoveryBps / 10_000).toFixed(2)}×`}
          caption="return per unit of drawdown"
        />
        <StatTile label="Consistency" value={bpsToPct(provider.consistencyBps, 0)} caption="month-to-month" />
        <StatTile label="Win rate" value={bpsToPct(provider.winRateBps, 0)} caption={`${provider.tradeCount.toLocaleString("en-US")} trades`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Equity curve" subtitle={`${provider.equityCurve.length} days`}>
          <AreaChart data={curve} height={220} format={{ kind: "money", currency: "USD" }} />
        </Panel>

        <Panel title="Drawdown" subtitle="Peak-to-trough, every day — not one worst-case figure">
          <AreaChart data={drawdown} height={220} tone="auto" format={{ kind: "percent" }} />
        </Panel>
      </div>

      <Panel title="Monthly performance" subtitle="Each bar is one month, on a shared scale">
        <div className="p-4">
          {provider.monthly.length ? (
            <div className="flex items-end gap-2 h-[120px]">
              {provider.monthly.map((m) => {
                const max = Math.max(...provider.monthly.map((x) => Math.abs(x.returnBps)), 1);
                const h = Math.max(3, (Math.abs(m.returnBps) / max) * 90);
                const up = m.returnBps >= 0;
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center justify-end gap-1.5 min-w-0">
                    <span className={cn("text-[10.5px] font-[family-name:var(--font-mono)] tabular-nums", up ? "text-pos" : "text-neg")}>
                      {up ? "+" : ""}{(m.returnBps / 100).toFixed(1)}%
                    </span>
                    <div
                      className={cn("w-full rounded-[3px]", up ? "bg-pos" : "bg-neg")}
                      style={{ height: `${h}px` }}
                      role="img"
                      aria-label={`${m.month}: ${(m.returnBps / 100).toFixed(1)} percent`}
                    />
                    <span className="text-[10px] text-ink-4 truncate w-full text-center">{m.month.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[13px] text-ink-3">Not enough history yet.</p>
          )}
        </div>
      </Panel>

      <div className="flex gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 shadow-e1">
        <Info className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
        <div className="text-[12.5px] text-ink-2 leading-relaxed">
          <p>
            Minimum allocation {formatAmount({ minor: provider.minAllocationMinor, currency: "USD", scale: 2 })} USD.
            The provider is paid {bpsToPct(provider.feeBps, 0)} of profit.
          </p>
          <p className="mt-1 text-ink-3">
            Simulated performance. Past results do not predict future returns. Copying a strategy risks your
            own capital and is not advice or a recommendation.
          </p>
        </div>
      </div>
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
      <div className="px-4 py-3 border-b border-line">
        <h2 className="text-[14px] font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-[12.5px] text-ink-3 mt-0.5">{subtitle}</p>}
      </div>
      <div className="p-4 pt-5">{children}</div>
    </section>
  );
}
