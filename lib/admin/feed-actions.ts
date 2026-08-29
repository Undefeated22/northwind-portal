"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission, auditIn, requestIp, AdminError } from "@/lib/admin/dal";
import { FEED_LIMITS } from "@/lib/market/feed";

export type FeedResult = { ok: true; message: string } | { ok: false; error: string };

const fail = (e: unknown): FeedResult =>
  e instanceof AdminError ? { ok: false, error: e.message } : { ok: false, error: "The change was not applied." };

const schema = z.object({
  bars: z.coerce.number().int().min(FEED_LIMITS.bars.min).max(FEED_LIMITS.bars.max),
  timeframe: z.enum(FEED_LIMITS.timeframes),
  refreshMs: z.coerce.number().int().min(FEED_LIMITS.refreshMs.min).max(FEED_LIMITS.refreshMs.max),
  streaming: z.coerce.boolean(),
  driftBps: z.coerce.number().int().min(FEED_LIMITS.driftBps.min).max(FEED_LIMITS.driftBps.max),
  volatilityBps: z.coerce.number().int().min(FEED_LIMITS.volatilityBps.min).max(FEED_LIMITS.volatilityBps.max),
});

/**
 * Change how the market chart behaves.
 *
 * `bars`, `timeframe`, `refreshMs` and `streaming` are display settings and
 * apply to any feed. `driftBps` and `volatilityBps` shape the SIMULATED feed
 * only, and are audited separately and prominently, because an operator moving
 * prices that clients trade against is market manipulation rather than a
 * setting. Against a licensed feed these two must be removed, not ignored.
 */
export async function updateFeedSettings(input: unknown): Promise<FeedResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid setting." };
  const d = parsed.data;

  try {
    const staff = await requirePermission("content.write");
    const ip = await requestIp();

    await db.$transaction(async (tx) => {
      const before = await tx.marketFeedSetting.findUnique({ where: { id: "singleton" } });
      await tx.marketFeedSetting.upsert({
        where: { id: "singleton" },
        create: { id: "singleton", ...d, updatedByUserId: staff.id },
        update: { ...d, updatedByUserId: staff.id },
      });
      await auditIn(tx, {
        actorUserId: staff.id, action: "market_feed.updated", entityType: "MarketFeedSetting",
        entityId: "singleton",
        before: before
          ? { bars: before.bars, timeframe: before.timeframe, refreshMs: before.refreshMs,
              streaming: before.streaming, driftBps: before.driftBps, volatilityBps: before.volatilityBps }
          : undefined,
        after: d,
        ip,
      });

      // Shaping the simulated price is recorded as its own event, so it is
      // findable in the audit log without reading every settings change.
      if (before && (before.driftBps !== d.driftBps || before.volatilityBps !== d.volatilityBps)) {
        await auditIn(tx, {
          actorUserId: staff.id, action: "market_feed.simulated_price_shaped",
          entityType: "MarketFeedSetting", entityId: "singleton",
          before: { driftBps: before.driftBps, volatilityBps: before.volatilityBps },
          after: { driftBps: d.driftBps, volatilityBps: d.volatilityBps },
          ip,
        });
      }
    });

    revalidatePath("/admin/trading");
    revalidatePath("/app/tools/web-trader");
    return { ok: true, message: d.streaming ? "Feed updated." : "Feed updated. Streaming is off; charts show a static snapshot." };
  } catch (e) { return fail(e); }
}
