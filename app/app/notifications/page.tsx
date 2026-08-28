import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import {
  listNotifications, getUnreadCounts, parseChannel,
  CHANNELS, CHANNEL_LABEL,
} from "@/lib/notifications/queries";
import { NotificationItem } from "@/components/domain/notification-item";
import { NotificationFilters } from "@/components/domain/notification-filters";
import { PageHeader } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: PageProps<"/app/notifications">) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };

  const channel = parseChannel(one("channel"));
  const unreadOnly = one("unread") === "1";

  const [{ rows, total }, counts] = await Promise.all([
    listNotifications({ channel, unreadOnly }),
    getUnreadCounts(),
  ]);

  const filtered = channel !== null || unreadOnly;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Notifications"
        description={
          counts.total > 0
            ? `${counts.total} unread across ${CHANNELS.filter((c) => counts.byChannel[c] > 0).length} channels.`
            : "Everything here has been read."
        }
      >
        <NotificationFilters
          channel={channel}
          unreadOnly={unreadOnly}
          counts={counts.byChannel}
          totalUnread={counts.total}
        />
      </PageHeader>

      <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
        {rows.length ? (
          <>
            <div className="divide-y divide-line">
              {rows.map((n) => <NotificationItem key={n.id} notification={n} />)}
            </div>
            {total > rows.length && (
              <p className="px-4 py-2.5 border-t border-line text-[12.5px] text-ink-3">
                Showing {rows.length} of {total}.
              </p>
            )}
          </>
        ) : (
          <EmptyState
            variant={filtered ? "filtered" : "empty"}
            icon={Inbox}
            title={
              filtered
                ? unreadOnly && channel
                  ? `No unread ${CHANNEL_LABEL[channel].toLowerCase()} notifications`
                  : unreadOnly
                    ? "Nothing unread"
                    : `No ${CHANNEL_LABEL[channel!].toLowerCase()} notifications`
                : "No notifications yet"
            }
            description={
              filtered
                ? "Try a different channel, or clear the filter."
                : "Trades, funding, security events, promotions and rewards will appear here as they happen."
            }
            action={
              filtered
                ? <LinkButton href="/app/notifications" variant="secondary" size="md">Clear filters</LinkButton>
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
}
