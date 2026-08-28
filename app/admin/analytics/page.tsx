import type { Metadata } from "next";
import { LineChart, Database, TriangleAlert } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { SOURCES, getSource } from "@/lib/analytics/sources";
import { Forbidden } from "@/components/admin/forbidden";
import { MetricRow, ChartRow, SourceAudit } from "@/components/admin/analytics-controls";
import { Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Analytics" };

const SURFACE_LABEL: Record<string, string> = {
  ADMIN_OVERVIEW: "Back office · Overview",
  ADMIN_TRADING: "Back office · Trading",
  CLIENT_DASHBOARD: "Client dashboard",
  CLIENT_TOOLS: "Client tools",
};

export default async function AdminAnalyticsPage() {
  const gate = await checkPermission("content.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const canWrite = gate.staff.permissions.has("content.write");

  const [metrics, charts] = await Promise.all([
    db.metricDefinition.findMany({
      orderBy: [{ source: "asc" }, { key: "asc" }],
      select: {
        id: true, key: true, label: true, source: true, sourceKey: true,
        unit: true, currency: true, scale: true, refreshSeconds: true, isActive: true,
        _count: { select: { samples: true, series: true } },
        samples: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } },
      },
    }),
    db.chartDefinition.findMany({
      orderBy: [{ surface: "asc" }, { ordinal: "asc" }],
      select: {
        id: true, key: true, title: true, subtitle: true, kind: true, surface: true,
        ordinal: true, span: true, windowDays: true, isActive: true,
        series: { orderBy: { ordinal: "asc" }, select: { label: true, colorSlot: true, metric: { select: { key: true, isActive: true } } } },
      },
    }),
  ]);

  const orphans = metrics.filter((m) => !getSource(m.sourceKey));
  const bySurface = new Map<string, typeof charts>();
  for (const c of charts) bySurface.set(c.surface, [...(bySurface.get(c.surface) ?? []), c]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Analytics</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          What the portal graphs is configuration, not code. Switch a chart on, reorder it, change its type or
          its window without a deploy.
          {!canWrite && " Your role can read this but not change it."}
        </p>
      </div>

      {orphans.length > 0 && (
        <div className="flex gap-3 rounded-[10px] bg-neg-soft px-4 py-3">
          <TriangleAlert className="size-5 text-neg shrink-0 mt-0.5" aria-hidden />
          <p className="text-[13px] text-ink-2">
            {orphans.length} metric{orphans.length === 1 ? "" : "s"} point at a source that no longer exists:{" "}
            <span className="font-[family-name:var(--font-mono)]">{orphans.map((o) => o.key).join(", ")}</span>.
            Charts using them will say so rather than draw zeros.
          </p>
        </div>
      )}

      {/* The whitelist, shown in the open. An admin picks from these; they never
          supply a query, which is the entire security model for this domain. */}
      <Section
        title={`Available sources (${SOURCES.length})`}
        description="A metric can only read from this list. Configuration never carries a query, a table name or a URL."
      >
        <SourceAudit />
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {SOURCES.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12.5px]">
                <Database className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                <span className="font-[family-name:var(--font-mono)] text-ink min-w-[230px]">{s.key}</span>
                <span className="text-ink-2 flex-1 min-w-[200px]">{s.describes}</span>
                <Badge tone="neutral">{s.unit.toLowerCase().replace(/_/g, " ")}</Badge>
                <Badge tone={s.series ? "accent" : "neutral"}>{s.series ? "series" : "snapshot"}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title={`Metrics (${metrics.length})`} description="Each one caches its own samples and refreshes on its own interval.">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {metrics.map((m) => (
              <MetricRow
                key={m.id}
                metric={{
                  id: m.id, key: m.key, label: m.label, source: m.source, sourceKey: m.sourceKey,
                  unit: m.unit, refreshSeconds: m.refreshSeconds, isActive: m.isActive,
                  sampleCount: m._count.samples, usedByCharts: m._count.series,
                  lastFetched: m.samples[0]?.createdAt ? formatRelative(m.samples[0].createdAt) : null,
                  orphaned: !getSource(m.sourceKey),
                }}
                canWrite={canWrite}
              />
            ))}
          </ul>
        </div>
      </Section>

      {[...bySurface.entries()].map(([surface, list]) => (
        <Section key={surface} title={SURFACE_LABEL[surface] ?? surface} description={`${list.length} chart${list.length === 1 ? "" : "s"}, in display order`}>
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <ul className="divide-y divide-line">
              {list.map((c, i) => (
                <ChartRow
                  key={c.id}
                  chart={{
                    id: c.id, key: c.key, title: c.title, kind: c.kind, span: c.span,
                    windowDays: c.windowDays, isActive: c.isActive, ordinal: c.ordinal,
                    series: c.series.map((s) => ({ label: s.label, metricKey: s.metric.key, metricActive: s.metric.isActive })),
                  }}
                  canWrite={canWrite}
                  isFirst={i === 0}
                  isLast={i === list.length - 1}
                />
              ))}
            </ul>
          </div>
        </Section>
      ))}

      {charts.length === 0 && (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 px-6 py-10 text-center">
          <LineChart className="size-6 text-ink-3 mx-auto" aria-hidden />
          <p className="text-[14px] text-ink mt-2">No charts configured yet.</p>
        </div>
      )}
    </div>
  );
}
