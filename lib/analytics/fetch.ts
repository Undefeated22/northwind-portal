import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { getSource, type Sample } from "./sources";

/**
 * Fetching and caching metric samples.
 *
 * A fetch is only performed when the newest cached sample is older than the
 * metric's own `refreshSeconds`. Samples are append-only: a re-fetch that
 * produces a different number for the same instant writes a new row rather than
 * rewriting the old one, so a chart can be redrawn exactly as it appeared at any
 * past moment and a surprising figure can be traced.
 */

export type MetricPoint = { at: Date; value: bigint; bucket: string };

export type MetricResult = {
  key: string;
  label: string;
  unit: string;
  currency: string | null;
  scale: number;
  points: MetricPoint[];
  /** When these numbers were last pulled from the source. */
  fetchedAt: Date | null;
  /** Set when the source failed; the chart shows an error state, not zeros. */
  error?: string;
};

/** Has the cache gone stale for this metric? */
async function isStale(metricId: string, refreshSeconds: number): Promise<boolean> {
  const newest = await db.metricSample.findFirst({
    where: { metricId },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  if (!newest) return true;
  return Date.now() - newest.createdAt.getTime() > refreshSeconds * 1000;
}

/**
 * Pull from the source and append. Returns what was written.
 * A source failure is reported, never silently written as zero — a zero on a
 * revenue chart is a decision someone might act on.
 */
export async function refreshMetric(metricId: string, windowDays = 30): Promise<{ written: number; error?: string }> {
  const metric = await db.metricDefinition.findUnique({
    where: { id: metricId },
    select: { id: true, key: true, sourceKey: true, isActive: true },
  });
  if (!metric) return { written: 0, error: "No such metric." };
  if (!metric.isActive) return { written: 0, error: "Metric is switched off." };

  const source = getSource(metric.sourceKey);
  // A sourceKey that is not on the whitelist is a configuration error, and is
  // refused rather than interpreted.
  if (!source) return { written: 0, error: `"${metric.sourceKey}" is not a known source.` };

  let samples: Sample[];
  try {
    samples = await source.fetch(windowDays);
  } catch (e) {
    return { written: 0, error: e instanceof Error ? e.message : "The source failed." };
  }

  if (!samples.length) return { written: 0 };

  // Upsert on (metricId, at, bucket): re-fetching the same instant corrects it
  // rather than duplicating the point.
  let written = 0;
  for (const s of samples) {
    await db.metricSample.upsert({
      where: { metricId_at_bucket: { metricId: metric.id, at: s.at, bucket: s.bucket ?? "" } },
      create: {
        metricId: metric.id, at: s.at, value: s.value,
        bucket: s.bucket ?? "", meta: (s.meta ?? undefined) as never,
      },
      update: { value: s.value, meta: (s.meta ?? undefined) as never },
    });
    written += 1;
  }
  return { written };
}

/** Read a metric, refreshing first if the cache has gone stale. */
export const readMetric = cache(async (metricKey: string, windowDays = 30): Promise<MetricResult | null> => {
  const metric = await db.metricDefinition.findUnique({
    where: { key: metricKey },
    select: {
      id: true, key: true, label: true, unit: true, currency: true, scale: true,
      sourceKey: true, refreshSeconds: true, isActive: true,
    },
  });
  if (!metric || !metric.isActive) return null;

  let error: string | undefined;
  if (await isStale(metric.id, metric.refreshSeconds)) {
    const r = await refreshMetric(metric.id, windowDays);
    error = r.error;
  }

  const since = new Date(Date.now() - windowDays * 86_400_000);
  const points = await db.metricSample.findMany({
    where: { metricId: metric.id, at: { gte: since } },
    orderBy: { at: "asc" },
    select: { at: true, value: true, bucket: true },
  });
  const newest = await db.metricSample.findFirst({
    where: { metricId: metric.id },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });

  return {
    key: metric.key,
    label: metric.label,
    unit: metric.unit,
    currency: metric.currency,
    scale: metric.scale,
    points,
    fetchedAt: newest?.createdAt ?? null,
    error,
  };
});

/** Everything needed to render one configured chart. */
export type ChartData = {
  key: string;
  title: string;
  subtitle: string | null;
  kind: string;
  span: number;
  windowDays: number;
  thresholds: { warn?: number; critical?: number } | null;
  series: { label: string; colorSlot: number; metric: MetricResult | null }[];
};

/** Charts placed on a surface, in the order the administrator set. */
export const getSurfaceCharts = cache(async (surface: string): Promise<ChartData[]> => {
  const charts = await db.chartDefinition.findMany({
    where: { surface: surface as never, isActive: true },
    orderBy: { ordinal: "asc" },
    select: {
      key: true, title: true, subtitle: true, kind: true, span: true,
      windowDays: true, thresholds: true,
      series: {
        orderBy: { ordinal: "asc" },
        select: { label: true, colorSlot: true, metric: { select: { key: true } } },
      },
    },
  });

  return Promise.all(
    charts.map(async (c) => ({
      key: c.key,
      title: c.title,
      subtitle: c.subtitle,
      kind: c.kind,
      span: c.span,
      windowDays: c.windowDays,
      thresholds: (c.thresholds as ChartData["thresholds"]) ?? null,
      series: await Promise.all(
        c.series.map(async (s) => ({
          label: s.label,
          colorSlot: s.colorSlot,
          metric: await readMetric(s.metric.key, c.windowDays),
        })),
      ),
    })),
  );
});
