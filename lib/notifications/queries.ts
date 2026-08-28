import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

/**
 * Notifications, scoped to the signed-in user.
 *
 * Everything here filters on `session.userId` rather than on an id from the
 * caller — a notification id in a URL is never enough to read or mark one.
 */

// Shared constants live in ./channels so a client component can import them
// without dragging the Prisma client into the browser bundle.
export {
  CHANNELS, CHANNEL_LABEL, parseChannel,
  type Channel, type NotificationView,
} from "./channels";

import { CHANNELS, type Channel, type NotificationView } from "./channels";

/** The tray: newest few, unread first so the reason you opened it is on top. */
export const getRecentNotifications = cache(async (limit = 8): Promise<NotificationView[]> => {
  const { userId } = await requireSession();
  const rows = await db.notification.findMany({
    where: { userId },
    orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }],
    take: limit,
    select: { id: true, channel: true, title: true, body: true, actionUrl: true, readAt: true, createdAt: true },
  });
  return rows as NotificationView[];
});

/** The full page: newest first, optionally one channel, optionally unread only. */
export const listNotifications = cache(async (opts: {
  channel?: Channel | null;
  unreadOnly?: boolean;
  take?: number;
} = {}) => {
  const { userId } = await requireSession();
  const where = {
    userId,
    ...(opts.channel ? { channel: opts.channel } : {}),
    ...(opts.unreadOnly ? { readAt: null } : {}),
  };

  const [rows, total] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: opts.take ?? 60,
      select: { id: true, channel: true, title: true, body: true, actionUrl: true, readAt: true, createdAt: true },
    }),
    db.notification.count({ where }),
  ]);
  return { rows: rows as NotificationView[], total };
});

/** Unread counts per channel, for the filter chips and the bell. */
export const getUnreadCounts = cache(async () => {
  const { userId } = await requireSession();
  const grouped = await db.notification.groupBy({
    by: ["channel"],
    where: { userId, readAt: null },
    _count: { _all: true },
  });

  const byChannel = Object.fromEntries(CHANNELS.map((c) => [c, 0])) as Record<Channel, number>;
  let total = 0;
  for (const g of grouped) {
    byChannel[g.channel as Channel] = g._count._all;
    total += g._count._all;
  }
  return { byChannel, total };
});
