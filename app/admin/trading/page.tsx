import type { Metadata } from "next";
import { ListOrdered, Layers } from "lucide-react";
import { db } from "@/lib/db";
import { liveMarks } from "@/lib/trading/live-marks";
import { markKey } from "@/lib/trading/mark";
import { checkPermission } from "@/lib/admin/dal";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { StatTile } from "@/components/data/figures";
import { getSurfaceCharts } from "@/lib/analytics/fetch";
import { StudyRow, HouseStudyForm } from "@/components/admin/chart-study-controls";
import { FeedControls } from "@/components/admin/feed-controls";
import { getFeedSettings } from "@/lib/market/feed";
import { ConfiguredChart } from "@/components/data/configured-chart";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { formatAmount, formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Trading" };

const px = (minor: bigint, scale: number) => (Number(minor) / 10 ** scale).toFixed(scale);
const lots = (minor: bigint) => (Number(minor) / 100).toFixed(2);

export default async function AdminTradingPage() {
  const gate = await checkPermission("trading.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;

  const canWriteContent = (await checkPermission("content.write")).ok;
  const feed = await getFeedSettings();
  const [charts, studies, orders, positions, instruments, counts] = await Promise.all([
    getSurfaceCharts("ADMIN_TRADING"),
    // Every overlay on every client's chart, house defaults included.
    db.chartStudy.findMany({
      orderBy: [{ instrumentId: "asc" }, { userId: "asc" }, { createdAt: "asc" }],
      select: {
        id: true, kind: true, period: true, priceMinor: true, colorSlot: true, label: true, userId: true,
        instrument: { select: { symbol: true, priceScale: true } },
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        createdBy: { select: { profile: { select: { displayName: true } } } },
      },
    }),
    db.order.findMany({
      orderBy: { placedAt: "desc" },
      take: 40,
      select: {
        id: true, side: true, type: true, status: true, requestedVolumeMinor: true,
        limitPriceMinor: true, placedAt: true,
        instrument: { select: { symbol: true, priceScale: true } },
        account: { select: { number: true, user: { select: { email: true, profile: { select: { displayName: true } } } } } },
      },
    }),
    db.position.findMany({
      where: { closedAt: null },
      orderBy: { openedAt: "desc" },
      select: {
        id: true, netVolumeMinor: true, averagePriceMinor: true, unrealisedPnlMinor: true,
        marginMinor: true, currency: true, scale: true, openedAt: true,
        instrument: { select: { symbol: true, priceScale: true, volumeScale: true, contractSize: true } },
        account: { select: { number: true, user: { select: { profile: { select: { displayName: true } } } } } },
      },
    }),
    db.instrument.findMany({
      orderBy: { symbol: "asc" },
      select: { id: true, symbol: true, displayName: true, assetClass: true, isActive: true, _count: { select: { orders: true, positions: true } } },
    }),
    db.order.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);

  // The desk sees the book marked LIVE; the stored mark only where a venue is silent.
  const marks = await liveMarks(positions.map((p) => ({ ...p, accountScale: p.scale })));
  const pnlOf = (p: (typeof positions)[number]) => marks.get(markKey(p.id, p.netVolumeMinor)) ?? p.unrealisedPnlMinor;
  const totalMargin = positions.reduce((n, p) => n + p.marginMinor, 0n);
  const totalPnl = positions.reduce((n, p) => n + pnlOf(p), 0n);
  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Trading</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">Order flow and open exposure across every client.</p>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile label="Open positions" value={String(positions.length)} caption="across all clients" emphasis />
        <StatTile label="Margin in use" value={formatAmount({ minor: totalMargin, currency: "USD", scale: 2 })} unit="USD" />
        <StatTile
          label="Floating P&L"
          value={formatAmount({ minor: totalPnl < 0n ? -totalPnl : totalPnl, currency: "USD", scale: 2 })}
          unit="USD"
          delta={Number(totalPnl) / 100}
          deltaKind="money"
        />
        {/* OrderStatus has no PENDING member, so byStatus.PENDING was always
            undefined and this tile reported "0 pending" no matter how many
            orders were resting. WORKING is the status that means live on the
            book; ACCEPTED is taken but not yet acknowledged. */}
        <StatTile
          label="Filled orders"
          value={String(byStatus.FILLED ?? 0)}
          caption={`${(byStatus.WORKING ?? 0) + (byStatus.ACCEPTED ?? 0)} working`}
        />
      </div>

      {charts.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {charts.map((c) => <ConfiguredChart key={c.key} chart={c} />)}
        </div>
      )}

      <Section
        title="Market feed"
        description="How the price chart behaves for every client."
      >
        <div className="rounded-card border border-line bg-surface shadow-e1 p-4">
          <FeedControls canWrite={canWriteContent} initial={feed} />
        </div>
      </Section>

      <Section
        title={`Chart overlays (${studies.length})`}
        description="Moving averages and price levels on client charts. A house overlay has no owner and appears on every client's chart for that instrument."
      >
        <div className="flex flex-col gap-3">
          {canWriteContent && (
            <div className="rounded-card border border-line bg-surface shadow-e1 p-4">
              <HouseStudyForm symbols={instruments.map((i) => i.symbol)} />
            </div>
          )}
          <div className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
            {studies.length ? (
              <ul className="divide-y divide-line">
                {studies.map((r) => (
                  <StudyRow
                    key={r.id}
                    canWrite={canWriteContent}
                    study={{
                      id: r.id,
                      symbol: r.instrument.symbol,
                      kind: r.kind as "SMA" | "EMA" | "LEVEL",
                      period: r.period,
                      priceText:
                        r.priceMinor !== null
                          ? `${r.priceMinor / 10n ** BigInt(r.instrument.priceScale)}.${(r.priceMinor % 10n ** BigInt(r.instrument.priceScale)).toString().padStart(r.instrument.priceScale, "0")}`
                          : null,
                      colorSlot: r.colorSlot,
                      label: r.label,
                      owner: r.userId ? (r.user?.profile?.displayName ?? r.user?.email ?? r.userId) : null,
                      placedBy: r.createdBy?.profile?.displayName ?? null,
                    }}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState
                icon={Layers}
                title="No overlays"
                description="Nothing has been drawn on a chart yet, and no house default is set."
              />
            )}
          </div>
        </div>
      </Section>

      <Section title={`Open positions (${positions.length})`}>
        <div className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
          {positions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="bg-sunken border-b border-line">
                    <th className="text-left label !text-[10px] px-3 py-2.5">Client</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Account</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Symbol</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Volume</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Avg price</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Margin</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Floating</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Opened</th>
                  </tr>
                </thead>
                <tbody>
                  {positions.map((p) => (
                    <tr key={p.id} className="border-b border-line last:border-0 hover:bg-sunken/50">
                      <td className="px-3 py-2 text-ink">{p.account.user.profile?.displayName ?? "—"}</td>
                      <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-ink-3">#{p.account.number}</td>
                      <td className="px-3 py-2 text-ink font-medium">{p.instrument.symbol}</td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{lots(p.netVolumeMinor)}</td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{px(p.averagePriceMinor, p.instrument.priceScale)}</td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{formatAmount({ minor: p.marginMinor, currency: "USD", scale: 2 })}</td>
                      <td className={cn("px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums", pnlOf(p) >= 0n ? "text-pos" : "text-neg")}>
                        {formatAmount({ minor: pnlOf(p), currency: "USD", scale: 2 }, { signed: true })}
                      </td>
                      <td className="px-3 py-2 text-ink-3 whitespace-nowrap">{formatRelative(p.openedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={Layers} title="No open positions" description="Nothing is currently at risk." />
          )}
        </div>
      </Section>

      <Section title="Recent orders" description="Newest 40 across all clients">
        <div className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
          {orders.length ? (
            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-[12.5px]">
                <thead className="sticky top-0">
                  <tr className="bg-sunken border-b border-line">
                    <th className="text-left label !text-[10px] px-3 py-2.5">Client</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Symbol</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Side</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Type</th>
                    <th className="text-right label !text-[10px] px-3 py-2.5">Volume</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Status</th>
                    <th className="text-left label !text-[10px] px-3 py-2.5">Placed</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id} className="border-b border-line last:border-0 hover:bg-sunken/50">
                      <td className="px-3 py-2 text-ink">{o.account.user.profile?.displayName ?? o.account.user.email}</td>
                      <td className="px-3 py-2 text-ink font-medium">{o.instrument.symbol}</td>
                      <td className={cn("px-3 py-2 font-medium", o.side === "BUY" ? "text-pos" : "text-neg")}>{o.side}</td>
                      <td className="px-3 py-2 text-ink-3">{o.type.toLowerCase().replace(/_/g, " ")}</td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{lots(o.requestedVolumeMinor)}</td>
                      <td className="px-3 py-2">
                        <Badge tone={o.status === "FILLED" ? "positive" : o.status === "REJECTED" || o.status === "CANCELLED" ? "negative" : "neutral"}>
                          {o.status.toLowerCase().replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-ink-3 whitespace-nowrap">{formatRelative(o.placedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={ListOrdered} title="No orders" description="Order flow will appear here." />
          )}
        </div>
      </Section>

      <Section title={`Instruments (${instruments.length})`}>
        <div className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {instruments.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2 text-[12.5px]">
                <span className="text-ink font-medium min-w-[90px]">{i.symbol}</span>
                <span className="text-ink-3 flex-1">{i.displayName}</span>
                <Badge tone="neutral">{i.assetClass.toLowerCase()}</Badge>
                <span className="text-ink-3">{i._count.orders} orders · {i._count.positions} positions</span>
                <Badge tone={i.isActive ? "positive" : "neutral"}>{i.isActive ? "active" : "disabled"}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </Section>
    </div>
  );
}
