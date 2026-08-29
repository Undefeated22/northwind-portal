"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { parseLevel } from "./studies";
import { CHART_BARS } from "./chart-window";

export type StudyResult = { ok: true; message: string } | { ok: false; error: string };

const addSchema = z.object({
  symbol: z.string().min(1).max(20),
  kind: z.enum(["SMA", "EMA", "LEVEL"]),
  // Bounded: a 10,000-bar average is not an indicator, it is a denial of service
  // on the render.
  period: z.coerce.number().int().min(2).max(CHART_BARS).optional(),
  price: z.string().trim().max(24).optional(),
  colorSlot: z.coerce.number().int().min(1).max(5).default(1),
  label: z.string().trim().max(40).optional(),
});

/** How many overlays one chart may carry. Past this it is a scribble. */
const MAX_PER_INSTRUMENT = 8;

export async function addStudy(raw: unknown): Promise<StudyResult> {
  const user = await requireUser();
  const parsed = addSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid overlay." };
  const p = parsed.data;

  const instrument = await db.instrument.findUnique({
    where: { symbol: p.symbol },
    select: { id: true, priceScale: true, isActive: true },
  });
  if (!instrument?.isActive) return { ok: false, error: `${p.symbol} is not on the book.` };

  const existing = await db.chartStudy.count({
    where: { userId: user.id, instrumentId: instrument.id },
  });
  if (existing >= MAX_PER_INSTRUMENT) {
    return { ok: false, error: `A chart holds ${MAX_PER_INSTRUMENT} overlays. Remove one first.` };
  }

  let priceMinor: bigint | null = null;
  let period: number | null = null;

  if (p.kind === "LEVEL") {
    // Parsed to the instrument's own scale, and refused rather than truncated
    // if it is finer — a silently dropped digit draws the line somewhere else.
    priceMinor = p.price ? parseLevel(p.price, instrument.priceScale) : null;
    if (priceMinor === null || priceMinor <= 0n) {
      return { ok: false, error: `Enter a price with up to ${instrument.priceScale} decimal places.` };
    }
  } else {
    period = p.period ?? 20;
  }

  await db.chartStudy.create({
    data: {
      userId: user.id,
      instrumentId: instrument.id,
      kind: p.kind,
      period,
      priceMinor,
      colorSlot: p.colorSlot,
      label: p.label || null,
    },
  });

  revalidatePath("/app/tools/web-trader");
  return {
    ok: true,
    message: p.kind === "LEVEL" ? "Level added." : `${p.kind} ${period} added.`,
  };
}

export async function removeStudy(id: string): Promise<StudyResult> {
  const user = await requireUser();
  // Scoped by userId: an id from the browser must not reach another client's
  // chart. deleteMany rather than delete so ownership is part of the filter.
  const { count } = await db.chartStudy.deleteMany({ where: { id, userId: user.id } });
  if (count === 0) return { ok: false, error: "That overlay is not yours, or is already gone." };

  revalidatePath("/app/tools/web-trader");
  return { ok: true, message: "Removed." };
}
