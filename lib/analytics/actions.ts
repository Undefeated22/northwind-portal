"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, auditIn, requestIp, AdminError } from "@/lib/admin/dal";
import { getSource } from "./sources";
import { refreshMetric } from "./fetch";

export type AnalyticsResult = { ok: true; message: string } | { ok: false; error: string };

const fail = (e: unknown): AnalyticsResult =>
  e instanceof AdminError ? { ok: false, error: e.message } : { ok: false, error: "The change was not applied." };

/* ─────────────────────────── metrics ───────────────────────────────────── */

export async function setMetricActive(metricId: string, isActive: boolean): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.metricDefinition.findUniqueOrThrow({
        where: { id: metricId }, select: { isActive: true, key: true },
      });
      await tx.metricDefinition.update({ where: { id: metricId }, data: { isActive } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "metric.toggled", entityType: "MetricDefinition",
        entityId: metricId, before: { isActive: before.isActive }, after: { isActive }, ip,
      });
    });
    revalidatePath("/admin", "layout");
    return { ok: true, message: isActive ? "Metric switched on." : "Metric switched off. Charts using it will say so." };
  } catch (e) { return fail(e); }
}

const refreshSchema = z.object({
  metricId: z.string().min(1),
  refreshSeconds: z.coerce.number().int().min(30).max(86_400),
});

export async function setMetricRefresh(input: { metricId: string; refreshSeconds: number }): Promise<AnalyticsResult> {
  const parsed = refreshSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Refresh must be between 30 seconds and 24 hours." };
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.metricDefinition.update({
        where: { id: parsed.data.metricId },
        data: { refreshSeconds: parsed.data.refreshSeconds },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "metric.refresh_changed", entityType: "MetricDefinition",
        entityId: parsed.data.metricId, after: { refreshSeconds: parsed.data.refreshSeconds }, ip,
      });
    });
    revalidatePath("/admin/analytics");
    return { ok: true, message: "Refresh interval updated." };
  } catch (e) { return fail(e); }
}

/** Pull now, ignoring the cache. */
export async function refreshNow(metricId: string): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    // Pull the widest window any chart using this metric asks for. A fixed 30
    // days would leave a 90-day chart permanently short of its own history.
    const users = await db.chartDefinition.findMany({
      where: { series: { some: { metricId } } },
      select: { windowDays: true },
    });
    const windowDays = Math.max(30, ...users.map((c) => c.windowDays));
    const result = await refreshMetric(metricId, windowDays);
    await db.auditLog.create({
      data: {
        actorUserId: staff.id, action: "metric.refreshed", entityType: "MetricDefinition",
        entityId: metricId, after: { written: result.written, windowDays, error: result.error ?? null }, ip,
      },
    });
    revalidatePath("/admin", "layout");
    if (result.error) return { ok: false, error: result.error };
    return { ok: true, message: `Pulled ${result.written} point${result.written === 1 ? "" : "s"}.` };
  } catch (e) { return fail(e); }
}

/* ─────────────────────── metric lifecycle ──────────────────────────────── */

const createMetricSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9._-]{2,48}$/, "Use lowercase letters, digits, dots, dashes."),
  label: z.string().trim().min(2).max(60),
  /** Must be a key from the whitelist. Never a query, a table or a URL. */
  sourceKey: z.string().trim().min(1),
  refreshSeconds: z.coerce.number().int().min(30).max(86_400).default(300),
});

/**
 * Create a metric from the source whitelist.
 *
 * The sourceKey is resolved against lib/analytics/sources.ts and refused if it
 * is not there. That refusal is the entire security model for this surface: if
 * configuration could carry a query, this form would become read access to every
 * row in the database, password hashes and the audit trail included.
 */
export async function createMetric(input: unknown): Promise<AnalyticsResult> {
  const parsed = createMetricSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid metric." };
  const d = parsed.data;

  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const source = getSource(d.sourceKey);
    if (!source) return { ok: false, error: `"${d.sourceKey}" is not on the source whitelist.` };

    const clash = await db.metricDefinition.findUnique({ where: { key: d.key }, select: { id: true } });
    if (clash) return { ok: false, error: `A metric with the key "${d.key}" already exists.` };

    await db.$transaction(async (tx) => {
      const created = await tx.metricDefinition.create({
        data: {
          key: d.key,
          label: d.label,
          // Derived from the registry, not from the form: the unit decides how
          // every figure is formatted, and a caller-supplied one could label
          // minor units as a percentage.
          source: sourceGroup(d.sourceKey),
          sourceKey: d.sourceKey,
          unit: source.unit as never,
          currency: source.unit === "MONEY_MINOR" ? "USD" : null,
          scale: source.unit === "MONEY_MINOR" ? 2 : source.unit === "PERCENT_BPS" ? 4 : 0,
          refreshSeconds: d.refreshSeconds,
          isActive: true,
        },
        select: { id: true },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "metric.created", entityType: "MetricDefinition",
        entityId: created.id, after: { key: d.key, sourceKey: d.sourceKey }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    return { ok: true, message: `Metric "${d.label}" created.` };
  } catch (e) { return fail(e); }
}

/** Which registry group a whitelisted key belongs to. */
function sourceGroup(sourceKey: string): "INTERNAL" | "MARKET_FEED" | "RESEARCH_FEED" | "BROKER" {
  if (sourceKey.startsWith("market.")) return "MARKET_FEED";
  if (sourceKey.startsWith("research.")) return "RESEARCH_FEED";
  if (sourceKey.startsWith("broker.")) return "BROKER";
  return "INTERNAL";
}

/**
 * Delete a metric.
 *
 * Refused while a chart still uses it: deleting it out from under a series would
 * either cascade a chart away silently or leave one pointing at nothing. The
 * samples go with it, which is why the confirmation says how many.
 */
export async function deleteMetric(metricId: string): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const metric = await db.metricDefinition.findUnique({
      where: { id: metricId },
      select: { key: true, label: true, _count: { select: { series: true, samples: true } } },
    });
    if (!metric) return { ok: false, error: "That metric is already gone." };
    if (metric._count.series > 0) {
      return {
        ok: false,
        error: `"${metric.label}" is used by ${metric._count.series} chart series. Remove those first.`,
      };
    }

    await db.$transaction(async (tx) => {
      await tx.metricSample.deleteMany({ where: { metricId } });
      await tx.metricDefinition.delete({ where: { id: metricId } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "metric.deleted", entityType: "MetricDefinition",
        entityId: metricId, before: { key: metric.key, samples: metric._count.samples }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    return { ok: true, message: `Deleted "${metric.label}" and ${metric._count.samples} samples.` };
  } catch (e) { return fail(e); }
}

/* ─────────────────────────── charts ────────────────────────────────────── */

export async function setChartActive(chartId: string, isActive: boolean): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      await tx.chartDefinition.update({ where: { id: chartId }, data: { isActive } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.toggled", entityType: "ChartDefinition",
        entityId: chartId, after: { isActive }, ip,
      });
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/app");
    return { ok: true, message: isActive ? "Chart shown." : "Chart hidden." };
  } catch (e) { return fail(e); }
}

const chartSchema = z.object({
  chartId: z.string().min(1),
  title: z.string().trim().min(2).max(80).optional(),
  kind: z.enum(["LINE", "AREA", "BAR", "DONUT", "STAT", "CANDLE"]).optional(),
  span: z.coerce.number().int().min(1).max(4).optional(),
  windowDays: z.coerce.number().int().min(1).max(365).optional(),
  ordinal: z.coerce.number().int().min(0).max(99).optional(),
});

export async function updateChart(input: z.infer<typeof chartSchema>): Promise<AnalyticsResult> {
  const parsed = chartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid change." };
  const { chartId, ...changes } = parsed.data;

  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const before = await tx.chartDefinition.findUniqueOrThrow({
        where: { id: chartId },
        select: { title: true, kind: true, span: true, windowDays: true, ordinal: true },
      });
      await tx.chartDefinition.update({ where: { id: chartId }, data: changes });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.updated", entityType: "ChartDefinition",
        entityId: chartId, before, after: changes, ip,
      });
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/app");
    return { ok: true, message: "Chart updated." };
  } catch (e) { return fail(e); }
}

/** Move a chart up or down within its surface. */
export async function reorderChart(chartId: string, direction: "up" | "down"): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    await db.$transaction(async (tx) => {
      const chart = await tx.chartDefinition.findUniqueOrThrow({
        where: { id: chartId }, select: { id: true, surface: true, ordinal: true },
      });
      const neighbour = await tx.chartDefinition.findFirst({
        where: {
          surface: chart.surface,
          ordinal: direction === "up" ? { lt: chart.ordinal } : { gt: chart.ordinal },
        },
        orderBy: { ordinal: direction === "up" ? "desc" : "asc" },
        select: { id: true, ordinal: true },
      });
      if (!neighbour) throw new AdminError("conflict", "That chart is already at the end.");

      // Swap through a sentinel so the unique ordering never collides mid-swap.
      await tx.chartDefinition.update({ where: { id: chart.id }, data: { ordinal: -1 } });
      await tx.chartDefinition.update({ where: { id: neighbour.id }, data: { ordinal: chart.ordinal } });
      await tx.chartDefinition.update({ where: { id: chart.id }, data: { ordinal: neighbour.ordinal } });

      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.reordered", entityType: "ChartDefinition",
        entityId: chartId, after: { direction }, ip,
      });
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/app");
    return { ok: true, message: "Order updated." };
  } catch (e) { return fail(e); }
}

/** Validate that every configured metric still points at a live source. */
const createChartSchema = z.object({
  key: z.string().trim().regex(/^[a-z][a-z0-9._-]{2,48}$/, "Use lowercase letters, digits, dots, dashes."),
  title: z.string().trim().min(2).max(80),
  subtitle: z.string().trim().max(120).optional(),
  kind: z.enum(["LINE", "AREA", "BAR", "DONUT", "STAT"]),
  surface: z.enum(["ADMIN_OVERVIEW", "ADMIN_TRADING", "CLIENT_DASHBOARD", "CLIENT_TOOLS"]),
  span: z.coerce.number().int().min(1).max(4).default(2),
  windowDays: z.coerce.number().int().min(1).max(365).default(30),
  /** At least one metric, or the chart renders an error the moment it is opened. */
  metricIds: z.array(z.string().min(1)).min(1, "Pick at least one metric.").max(4),
});

/** Create a chart and its series in one transaction. */
export async function createChart(input: unknown): Promise<AnalyticsResult> {
  const parsed = createChartSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid chart." };
  const d = parsed.data;

  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const clash = await db.chartDefinition.findUnique({ where: { key: d.key }, select: { id: true } });
    if (clash) return { ok: false, error: `A chart with the key "${d.key}" already exists.` };

    const metrics = await db.metricDefinition.findMany({
      where: { id: { in: d.metricIds } },
      select: { id: true, label: true },
    });
    if (metrics.length !== d.metricIds.length) {
      return { ok: false, error: "One of those metrics no longer exists." };
    }

    // Appended, not inserted: a new chart at ordinal 0 would silently push every
    // existing one down the surface it was placed on.
    const last = await db.chartDefinition.findFirst({
      where: { surface: d.surface as never },
      orderBy: { ordinal: "desc" },
      select: { ordinal: true },
    });

    await db.$transaction(async (tx) => {
      const created = await tx.chartDefinition.create({
        data: {
          key: d.key, title: d.title, subtitle: d.subtitle || null,
          kind: d.kind as never, surface: d.surface as never,
          span: d.span, windowDays: d.windowDays,
          ordinal: (last?.ordinal ?? -1) + 1,
          isActive: true,
          series: {
            create: d.metricIds.map((metricId, i) => ({
              metricId,
              label: metrics.find((m) => m.id === metricId)?.label ?? "Series",
              colorSlot: (i % 5) + 1,
              ordinal: i,
            })),
          },
        },
        select: { id: true },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.created", entityType: "ChartDefinition",
        entityId: created.id, after: { key: d.key, surface: d.surface, series: d.metricIds.length }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
    return { ok: true, message: `"${d.title}" created on ${d.surface.toLowerCase().replace(/_/g, " ")}.` };
  } catch (e) { return fail(e); }
}

/** Delete a chart and its series. Samples survive: they belong to the metric. */
export async function deleteChart(chartId: string): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const chart = await db.chartDefinition.findUnique({
      where: { id: chartId },
      select: { key: true, title: true, surface: true },
    });
    if (!chart) return { ok: false, error: "That chart is already gone." };

    await db.$transaction(async (tx) => {
      // ChartSeries cascades from the chart; the metrics and their samples do not.
      await tx.chartDefinition.delete({ where: { id: chartId } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.deleted", entityType: "ChartDefinition",
        entityId: chartId, before: { key: chart.key, title: chart.title, surface: chart.surface }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
    return { ok: true, message: `"${chart.title}" deleted.` };
  } catch (e) { return fail(e); }
}

/** Move a chart to another surface, appended at the end of it. */
export async function setChartSurface(chartId: string, surface: string): Promise<AnalyticsResult> {
  const allowed = ["ADMIN_OVERVIEW", "ADMIN_TRADING", "CLIENT_DASHBOARD", "CLIENT_TOOLS"];
  if (!allowed.includes(surface)) return { ok: false, error: "That is not a surface." };
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();
    const last = await db.chartDefinition.findFirst({
      where: { surface: surface as never },
      orderBy: { ordinal: "desc" },
      select: { ordinal: true },
    });
    await db.$transaction(async (tx) => {
      const before = await tx.chartDefinition.findUniqueOrThrow({
        where: { id: chartId }, select: { surface: true },
      });
      await tx.chartDefinition.update({
        where: { id: chartId },
        data: { surface: surface as never, ordinal: (last?.ordinal ?? -1) + 1 },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.moved", entityType: "ChartDefinition",
        entityId: chartId, before: { surface: before.surface }, after: { surface }, ip,
      });
    });
    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
    return { ok: true, message: `Moved to ${surface.toLowerCase().replace(/_/g, " ")}.` };
  } catch (e) { return fail(e); }
}

/** Add a metric as a new series on an existing chart. */
export async function addSeries(chartId: string, metricId: string): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const [chart, metric] = await Promise.all([
      db.chartDefinition.findUnique({
        where: { id: chartId },
        select: { title: true, _count: { select: { series: true } } },
      }),
      db.metricDefinition.findUnique({ where: { id: metricId }, select: { label: true } }),
    ]);
    if (!chart || !metric) return { ok: false, error: "That chart or metric no longer exists." };
    if (chart._count.series >= 4) return { ok: false, error: "A chart carries at most four series." };

    const dupe = await db.chartSeries.findFirst({ where: { chartId, metricId }, select: { id: true } });
    if (dupe) return { ok: false, error: `"${metric.label}" is already on this chart.` };

    await db.$transaction(async (tx) => {
      await tx.chartSeries.create({
        data: {
          chartId, metricId, label: metric.label,
          colorSlot: (chart._count.series % 5) + 1,
          ordinal: chart._count.series,
        },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.series_added", entityType: "ChartDefinition",
        entityId: chartId, after: { metric: metric.label }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
    return { ok: true, message: `"${metric.label}" added to ${chart.title}.` };
  } catch (e) { return fail(e); }
}

/** Remove a series. The last one cannot go — a chart with none renders an error. */
export async function removeSeries(seriesId: string): Promise<AnalyticsResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const series = await db.chartSeries.findUnique({
      where: { id: seriesId },
      select: { chartId: true, label: true, chart: { select: { title: true, _count: { select: { series: true } } } } },
    });
    if (!series) return { ok: false, error: "That series is already gone." };
    if (series.chart._count.series <= 1) {
      return { ok: false, error: "A chart needs at least one series. Delete the chart instead." };
    }

    await db.$transaction(async (tx) => {
      await tx.chartSeries.delete({ where: { id: seriesId } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart.series_removed", entityType: "ChartDefinition",
        entityId: series.chartId, before: { metric: series.label }, ip,
      });
    });

    revalidatePath("/admin", "layout");
    revalidatePath("/app", "layout");
    return { ok: true, message: `"${series.label}" removed from ${series.chart.title}.` };
  } catch (e) { return fail(e); }
}

export async function auditSources(): Promise<AnalyticsResult> {
  try {
    await requirePermission("content.read");
    const metrics = await db.metricDefinition.findMany({ select: { key: true, sourceKey: true } });
    const orphans = metrics.filter((m) => !getSource(m.sourceKey));
    return orphans.length
      ? { ok: false, error: `${orphans.length} metric(s) point at a source that no longer exists: ${orphans.map((o) => o.key).join(", ")}` }
      : { ok: true, message: `All ${metrics.length} metrics resolve to a known source.` };
  } catch (e) { return fail(e); }
}
