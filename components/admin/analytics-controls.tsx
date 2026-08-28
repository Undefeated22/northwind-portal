"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, ChevronUp, ChevronDown, Check, AlertCircle, ShieldCheck } from "lucide-react";
import {
  setMetricActive, setMetricRefresh, refreshNow,
  setChartActive, updateChart, reorderChart, auditSources,
  type AnalyticsResult,
} from "@/lib/analytics/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

function useAnalyticsAction() {
  const router = useRouter();
  const [result, setResult] = React.useState<AnalyticsResult | null>(null);
  const [pending, startTransition] = React.useTransition();
  const run = (fn: () => Promise<AnalyticsResult>) =>
    startTransition(async () => {
      setResult(null);
      const r = await fn();
      setResult(r);
      if (r.ok) router.refresh();
    });
  return { result, pending, run };
}

function Msg({ result }: { result: AnalyticsResult | null }) {
  if (!result) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[12px]", result.ok ? "text-pos" : "text-neg")}>
      {result.ok ? <Check className="size-3.5" aria-hidden /> : <AlertCircle className="size-3.5" aria-hidden />}
      {result.ok ? result.message : result.error}
    </span>
  );
}

const KINDS = ["LINE", "AREA", "BAR", "DONUT", "STAT"] as const;
const WINDOWS = [1, 7, 30, 90, 365];

export function MetricRow({
  metric, canWrite,
}: {
  metric: {
    id: string; key: string; label: string; source: string; sourceKey: string;
    unit: string; refreshSeconds: number; isActive: boolean;
    sampleCount: number; usedByCharts: number; lastFetched: string | null; orphaned: boolean;
  };
  canWrite: boolean;
}) {
  const { result, pending, run } = useAnalyticsAction();
  const [refresh, setRefresh] = React.useState(metric.refreshSeconds);

  return (
    <li className={cn("flex flex-wrap items-center gap-3 px-4 py-3 text-[12.5px]", metric.orphaned && "bg-neg-soft/30")}>
      <div className="min-w-[190px] flex-1">
        <p className="text-[13.5px] font-medium text-ink">{metric.label}</p>
        <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
          {metric.key} → {metric.sourceKey}
        </p>
      </div>

      <Badge tone="neutral">{metric.source.toLowerCase().replace(/_/g, " ")}</Badge>
      <Badge tone="neutral">{metric.unit.toLowerCase().replace(/_/g, " ")}</Badge>
      {metric.orphaned && <Badge tone="negative">source missing</Badge>}

      <span className="text-ink-3 whitespace-nowrap">
        {metric.sampleCount.toLocaleString("en-US")} samples
        {metric.lastFetched && ` · ${metric.lastFetched}`}
      </span>
      <span className="text-ink-3 whitespace-nowrap">
        used by {metric.usedByCharts} chart{metric.usedByCharts === 1 ? "" : "s"}
      </span>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-ink-3">
            every
            <select
              value={refresh}
              onChange={(e) => {
                const v = Number(e.currentTarget.value);
                setRefresh(v);
                run(() => setMetricRefresh({ metricId: metric.id, refreshSeconds: v }));
              }}
              aria-label={`Refresh interval for ${metric.label}`}
              className="h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12px] text-ink outline-none focus:border-accent"
            >
              {[60, 300, 900, 3600, 21_600, 86_400].map((s) => (
                <option key={s} value={s}>{s < 3600 ? `${s / 60}m` : `${s / 3600}h`}</option>
              ))}
            </select>
          </label>

          <Button
            variant="secondary" size="sm" disabled={pending || metric.orphaned}
            onClick={() => run(() => refreshNow(metric.id))}
          >
            <RefreshCw aria-hidden /> {pending ? "Pulling…" : "Pull now"}
          </Button>

          <Button
            variant={metric.isActive ? "quiet" : "secondary"} size="sm" disabled={pending}
            onClick={() => run(() => setMetricActive(metric.id, !metric.isActive))}
          >
            {metric.isActive ? "Switch off" : "Switch on"}
          </Button>
        </div>
      )}

      <Badge tone={metric.isActive ? "positive" : "neutral"}>{metric.isActive ? "on" : "off"}</Badge>
      <Msg result={result} />
    </li>
  );
}

export function ChartRow({
  chart, canWrite, isFirst, isLast,
}: {
  chart: {
    id: string; key: string; title: string; kind: string; span: number;
    windowDays: number; isActive: boolean; ordinal: number;
    series: { label: string; metricKey: string; metricActive: boolean }[];
  };
  canWrite: boolean;
  isFirst: boolean;
  isLast: boolean;
}) {
  const { result, pending, run } = useAnalyticsAction();
  const brokenSeries = chart.series.filter((s) => !s.metricActive);

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3 text-[12.5px]">
      {canWrite && (
        <div className="flex flex-col gap-0.5 shrink-0">
          <button
            type="button" disabled={pending || isFirst}
            onClick={() => run(() => reorderChart(chart.id, "up"))}
            aria-label={`Move ${chart.title} up`}
            className="grid place-items-center size-5 rounded text-ink-3 hover:bg-sunken hover:text-ink disabled:opacity-30"
          >
            <ChevronUp className="size-3.5" aria-hidden />
          </button>
          <button
            type="button" disabled={pending || isLast}
            onClick={() => run(() => reorderChart(chart.id, "down"))}
            aria-label={`Move ${chart.title} down`}
            className="grid place-items-center size-5 rounded text-ink-3 hover:bg-sunken hover:text-ink disabled:opacity-30"
          >
            <ChevronDown className="size-3.5" aria-hidden />
          </button>
        </div>
      )}

      <div className="min-w-[180px] flex-1">
        <p className="text-[13.5px] font-medium text-ink">{chart.title}</p>
        <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
          {chart.series.map((s) => s.metricKey).join(", ") || "no series"}
        </p>
      </div>

      {brokenSeries.length > 0 && <Badge tone="warning">metric off</Badge>}

      {canWrite ? (
        <>
          <select
            value={chart.kind}
            onChange={(e) => run(() => updateChart({ chartId: chart.id, kind: e.currentTarget.value as never }))}
            aria-label={`Chart type for ${chart.title}`}
            className="h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12px] text-ink outline-none focus:border-accent"
          >
            {KINDS.map((k) => <option key={k} value={k}>{k.toLowerCase()}</option>)}
          </select>

          <select
            value={chart.windowDays}
            onChange={(e) => run(() => updateChart({ chartId: chart.id, windowDays: Number(e.currentTarget.value) }))}
            aria-label={`Window for ${chart.title}`}
            className="h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12px] text-ink outline-none focus:border-accent"
          >
            {WINDOWS.map((d) => <option key={d} value={d}>{d === 1 ? "latest" : `${d}d`}</option>)}
          </select>

          <select
            value={chart.span}
            onChange={(e) => run(() => updateChart({ chartId: chart.id, span: Number(e.currentTarget.value) }))}
            aria-label={`Width for ${chart.title}`}
            className="h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12px] text-ink outline-none focus:border-accent"
          >
            {[1, 2].map((s) => <option key={s} value={s}>{s === 1 ? "narrow" : "wide"}</option>)}
          </select>

          <Button
            variant={chart.isActive ? "quiet" : "secondary"} size="sm" disabled={pending}
            onClick={() => run(() => setChartActive(chart.id, !chart.isActive))}
          >
            {chart.isActive ? "Hide" : "Show"}
          </Button>
        </>
      ) : (
        <>
          <Badge tone="neutral">{chart.kind.toLowerCase()}</Badge>
          <Badge tone="neutral">{chart.windowDays === 1 ? "latest" : `${chart.windowDays}d`}</Badge>
        </>
      )}

      <Badge tone={chart.isActive ? "positive" : "neutral"}>{chart.isActive ? "shown" : "hidden"}</Badge>
      <Msg result={result} />
    </li>
  );
}

/** Checks that every configured metric still resolves to a source on the whitelist. */
export function SourceAudit() {
  const { result, pending, run } = useAnalyticsAction();
  return (
    <div className="flex items-center gap-2">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => auditSources())}>
        <ShieldCheck aria-hidden /> {pending ? "Checking…" : "Check every metric resolves"}
      </Button>
      <Msg result={result} />
    </div>
  );
}
