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
