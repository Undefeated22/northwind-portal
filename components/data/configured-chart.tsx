import { TriangleAlert, Clock } from "lucide-react";
import type { ChartData } from "@/lib/analytics/fetch";
import { AllocationDonut } from "./donut";
import { Sparkline } from "./sparkline";
import { Badge } from "@/components/ui/badge";
import { formatValue, toNumber } from "@/lib/analytics/format";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * Renders whatever an administrator configured.
 *
 * The chart KIND is data, so this switches on it rather than each surface
 * hard-coding a component. Formatting comes from the metric's declared unit —
 * the same principle as the table's column types: a value carries how to read
 * it, so no caller has to guess.
 */

export function ConfiguredChart({ chart }: { chart: ChartData }) {
  const failed = chart.series.filter((s) => s.metric?.error);
  const missing = chart.series.filter((s) => !s.metric);
  const fetchedAt = chart.series.map((s) => s.metric?.fetchedAt).filter(Boolean).sort()[0] as Date | undefined;

  return (
    <section
      className={cn(
        "rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden flex flex-col",
        chart.span >= 2 ? "sm:col-span-2" : "col-span-1",
      )}
    >
      <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-line">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-ink">{chart.title}</h3>
          {chart.subtitle && <p className="text-[12.5px] text-ink-3 mt-0.5">{chart.subtitle}</p>}
        </div>
        {fetchedAt && (
          <span className="inline-flex items-center gap-1 text-[11px] text-ink-4 shrink-0" title="When these numbers were last pulled">
            <Clock className="size-3" aria-hidden /> {formatRelative(fetchedAt)}
          </span>
        )}
      </div>

      {/* A source failure shows as a failure. Rendering zeros would be a number
          someone might act on. */}
      {(failed.length > 0 || missing.length > 0) ? (
        <div className="flex items-start gap-2.5 px-4 py-5">
          <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
          <div>
            <p className="text-[13px] text-ink">This chart could not be drawn</p>
            <p className="text-[12.5px] text-ink-3 mt-0.5">
              {missing.length > 0
                ? "A metric it uses is switched off."
                : failed[0]?.metric?.error}
            </p>
          </div>
        </div>
      ) : (
        <div className="p-4">
          <ChartBody chart={chart} />
        </div>
      )}
    </section>
  );
}

function ChartBody({ chart }: { chart: ChartData }) {
  switch (chart.kind) {
    case "STAT":      return <Stat chart={chart} />;
    case "DONUT":     return <Donut chart={chart} />;
    case "BAR":       return <Bars chart={chart} />;
    default:          return <Lines chart={chart} />;
  }
}

/** A single headline figure, with threshold banding when configured. */
function Stat({ chart }: { chart: ChartData }) {
  const s = chart.series[0];
  const m = s?.metric;
  const latest = m?.points.at(-1);
  if (!m || !latest) return <p className="text-[13px] text-ink-3">No data yet.</p>;

  const n = Number(latest.value);
  const tone =
    chart.thresholds?.critical !== undefined && n >= chart.thresholds.critical ? "text-neg"
    : chart.thresholds?.warn !== undefined && n >= chart.thresholds.warn ? "text-warn"
    : "text-ink";

  return (
    <div>
      <p className={cn("text-[30px] leading-none font-semibold font-[family-name:var(--font-mono)] tabular-nums", tone)}>
        {formatValue(latest.value, m.unit, m.currency, m.scale)}
      </p>
      <p className="text-[12px] text-ink-3 mt-1.5">{s.label}</p>
      {tone !== "text-ink" && (
        <Badge tone={tone === "text-neg" ? "negative" : "warning"} className="mt-2">
          {tone === "text-neg" ? "Above critical" : "Above warning"}
        </Badge>
      )}
    </div>
  );
}

/** Grouped values as a share. Uses the validated categorical slots. */
function Donut({ chart }: { chart: ChartData }) {
  const m = chart.series[0]?.metric;
  if (!m) return null;
  const latestAt = m.points.at(-1)?.at.getTime();
  const rows = m.points
    .filter((p) => p.at.getTime() === latestAt && p.bucket)
    .map((p, i) => ({
      label: p.bucket.charAt(0) + p.bucket.slice(1).toLowerCase(),
      value: Number(p.value),
      slot: (i % 5) + 1,
    }));

  if (!rows.length) return <p className="text-[13px] text-ink-3">No open exposure.</p>;
  const total = rows.reduce((n, r) => n + r.value, 0) || 1;
  return <AllocationDonut data={rows.map((r) => ({ ...r, value: (r.value / total) * 100 }))} />;
}

/** Bars on a shared scale, so two months are actually comparable. */
function Bars({ chart }: { chart: ChartData }) {
  const m = chart.series[0]?.metric;
  if (!m || !m.points.length) return <p className="text-[13px] text-ink-3">No data yet.</p>;

  const grouped = m.points.some((p) => p.bucket);
  const rows = grouped
    ? m.points.filter((p) => p.at.getTime() === m.points.at(-1)!.at.getTime())
    : m.points;
  const max = Math.max(...rows.map((r) => Math.abs(toNumber(r.value, m.unit, m.scale))), 1);

  return (
    <div className="flex items-end gap-[3px] h-[130px]">
      {rows.map((r, i) => {
        const v = toNumber(r.value, m.unit, m.scale);
        return (
          <div
            key={`${r.at.toISOString()}-${r.bucket}-${i}`}
            className="flex-1 min-w-0 rounded-t-[2px] transition-colors"
            style={{
              height: `${Math.max(2, (Math.abs(v) / max) * 100)}%`,
              background: `var(--cat-${chart.series[0].colorSlot})`,
              opacity: 0.85,
            }}
            title={`${grouped ? r.bucket : r.at.toISOString().slice(0, 10)}: ${formatValue(r.value, m.unit, m.currency, m.scale)}`}
            role="img"
            aria-label={`${grouped ? r.bucket : r.at.toISOString().slice(0, 10)}: ${formatValue(r.value, m.unit, m.currency, m.scale)}`}
          />
        );
      })}
    </div>
  );
}

/** One or more series over time, on one shared y-scale. */
function Lines({ chart }: { chart: ChartData }) {
  const series = chart.series.filter((s) => s.metric?.points.length);
  if (!series.length) return <p className="text-[13px] text-ink-3">No data yet.</p>;

  // Never a dual axis: two measures of different scale get two charts.
  const all = series.flatMap((s) => s.metric!.points.map((p) => toNumber(p.value, s.metric!.unit, s.metric!.scale)));
  const domain: [number, number] = [Math.min(...all, 0), Math.max(...all, 1)];

  return (
    <div className="flex flex-col gap-3">
      {series.map((s) => {
        const m = s.metric!;
        const values = m.points.map((p) => toNumber(p.value, m.unit, m.scale));
        const latest = m.points.at(-1)!;
        return (
          <div key={s.label} className="flex items-center gap-3">
            <span className="size-2.5 rounded-[3px] shrink-0" style={{ background: `var(--cat-${s.colorSlot})` }} aria-hidden />
            <span className="text-[12.5px] text-ink-2 w-[110px] shrink-0 truncate">{s.label}</span>
            <Sparkline data={values} domain={domain} width={220} height={34} tone="neutral" label={`${s.label} over time`} />
            <span className="ml-auto text-[13px] font-[family-name:var(--font-mono)] tabular-nums text-ink shrink-0">
              {formatValue(latest.value, m.unit, m.currency, m.scale)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
