"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

export type NotifyResult = { ok: true; unread: number } | { ok: false; error: string };

/**
 * Marking read is always scoped by userId in the WHERE clause, so a guessed id
 * matches zero rows rather than someone else's notification.
 */
async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function markRead(id: string): Promise<NotifyResult> {
  const { userId } = await requireSession();
  // updateMany, not update: `where` carries the ownership check, and a miss is
  // a no-op rather than a thrown "record not found" that confirms it exists.
  await db.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/app", "layout");
  return { ok: true, unread: await unreadCount(userId) };
}

export async function markUnread(id: string): Promise<NotifyResult> {
  const { userId } = await requireSession();
  await db.notification.updateMany({
    where: { id, userId, readAt: { not: null } },
    data: { readAt: null },
  });
  revalidatePath("/app", "layout");
  return { ok: true, unread: await unreadCount(userId) };
}

/** Optionally scoped to one channel, so "clear Promotions" does not clear Security. */
export async function markAllRead(channel?: string): Promise<NotifyResult> {
  const { userId } = await requireSession();
  await db.notification.updateMany({
    where: { userId, readAt: null, ...(channel ? { channel: channel as never } : {}) },
    data: { readAt: new Date() },
  });
  revalidatePath("/app", "layout");
  return { ok: true, unread: await unreadCount(userId) };
}
