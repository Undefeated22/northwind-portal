"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, auditIn, requestIp, AdminError } from "@/lib/admin/dal";
import { parseLevel } from "@/lib/trading/studies";
import { CHART_BARS } from "@/lib/trading/chart-window";

export type StudyAdminResult = { ok: true; message: string } | { ok: false; error: string };

const fail = (e: unknown): StudyAdminResult =>
  e instanceof AdminError ? { ok: false, error: e.message } : { ok: false, error: "The change was not applied." };

const houseSchema = z.object({
  symbol: z.string().min(1).max(20),
  kind: z.enum(["SMA", "EMA", "LEVEL"]),
  period: z.coerce.number().int().min(2).max(CHART_BARS).optional(),
  price: z.string().trim().max(24).optional(),
  colorSlot: z.coerce.number().int().min(1).max(5).default(1),
  label: z.string().trim().max(40).optional(),
});

/** House defaults per instrument. Past a few, every client's chart is a scribble. */
const MAX_HOUSE_PER_INSTRUMENT = 4;

/**
 * Place an overlay on every client's chart for one instrument.
 *
 * A house default has no owner — userId is null — which is what makes it apply
 * to everyone. `createdByUserId` records which staff member placed it, because
 * an overlay that appears on every client's screen with nobody's name against
 * it is not something anyone can be asked about later.
 */
export async function addHouseStudy(raw: unknown): Promise<StudyAdminResult> {
  try {
    const staff = await requirePermission("content.write");
    const parsed = houseSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid overlay." };
    const p = parsed.data;
    const ip = await requestIp();

    const instrument = await db.instrument.findUnique({
      where: { symbol: p.symbol },
      select: { id: true, priceScale: true, isActive: true },
    });
    if (!instrument?.isActive) return { ok: false, error: `${p.symbol} is not on the book.` };

    const existing = await db.chartStudy.count({
      where: { instrumentId: instrument.id, userId: null },
    });
    if (existing >= MAX_HOUSE_PER_INSTRUMENT) {
      return { ok: false, error: `${p.symbol} already carries ${MAX_HOUSE_PER_INSTRUMENT} house overlays. Remove one first.` };
    }

    let priceMinor: bigint | null = null;
    let period: number | null = null;
    if (p.kind === "LEVEL") {
      priceMinor = p.price ? parseLevel(p.price, instrument.priceScale) : null;
      if (priceMinor === null || priceMinor <= 0n) {
        return { ok: false, error: `Enter a price with up to ${instrument.priceScale} decimal places.` };
      }
    } else {
      period = p.period ?? 20;
    }

    await db.$transaction(async (tx) => {
      const created = await tx.chartStudy.create({
        data: {
          userId: null,
          createdByUserId: staff.id,
          instrumentId: instrument.id,
          kind: p.kind,
          period,
          priceMinor,
          colorSlot: p.colorSlot,
          label: p.label || null,
        },
        select: { id: true },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart_study.house_added",
        entityType: "ChartStudy", entityId: created.id,
        after: { symbol: p.symbol, kind: p.kind, period, priceMinor: priceMinor?.toString() ?? null }, ip,
      });
    });

    revalidatePath("/admin/trading");
    revalidatePath("/app/tools/web-trader");
    return { ok: true, message: `Added to every client's ${p.symbol} chart.` };
  } catch (e) { return fail(e); }
}

/**
 * Remove any overlay — a house default, or one a client placed.
 *
 * Removing a client's own drawing is a real intervention, so it is audited with
 * whose it was. Staff should be able to clear something abusive or broken, and
 * anyone should be able to see afterwards that they did.
 */
export async function removeAnyStudy(id: string): Promise<StudyAdminResult> {
  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    const study = await db.chartStudy.findUnique({
      where: { id },
      select: {
        id: true, kind: true, period: true, priceMinor: true, userId: true,
        instrument: { select: { symbol: true } },
        user: { select: { email: true } },
      },
    });
    if (!study) return { ok: false, error: "That overlay is already gone." };

    await db.$transaction(async (tx) => {
      await tx.chartStudy.delete({ where: { id } });
      await auditIn(tx, {
        actorUserId: staff.id, action: "chart_study.removed",
        entityType: "ChartStudy", entityId: id,
        before: {
          symbol: study.instrument.symbol,
          kind: study.kind,
          period: study.period,
          priceMinor: study.priceMinor?.toString() ?? null,
          // Named, so a removal from a client's chart is not anonymous.
          owner: study.userId ? (study.user?.email ?? study.userId) : "house default",
        },
        ip,
      });
    });

    revalidatePath("/admin/trading");
    revalidatePath("/app/tools/web-trader");
    return {
      ok: true,
      message: study.userId ? "Removed from that client's chart." : "House overlay removed.",
    };
  } catch (e) { return fail(e); }
}
