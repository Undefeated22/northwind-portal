"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Inbox } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { NotificationItem } from "@/components/domain/notification-item";
import { markAllRead } from "@/lib/notifications/actions";
import type { NotificationView } from "@/lib/notifications/channels";
import { cn } from "@/lib/cn";

/**
 * The tray.
 *
 * Replaces a bell that linked to the support page. Unread sit first, because the
 * reason someone opens this is to see what changed — and nothing is marked read
 * merely by looking.
 */
export function NotificationTray({
  notifications,
  unread,
}: {
  notifications: NotificationView[];
  unread: number;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative grid place-items-center size-9 rounded-control text-ink-2 hover:bg-sunken transition-colors outline-none"
        >
          <Bell className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span
              className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 grid place-items-center rounded-full
                         bg-accent text-accent-fg text-[10px] font-semibold font-[family-name:var(--font-mono)]
                         ring-2 ring-surface"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[min(92vw,380px)] overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-b border-line">
          <h2 className="text-[13.5px] font-semibold text-ink">
            Notifications
            {unread > 0 && <span className="text-ink-3 font-normal"> · {unread} unread</span>}
          </h2>
          {unread > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => startTransition(async () => { await markAllRead(); router.refresh(); })}
              className="inline-flex items-center gap-1.5 text-[12px] text-accent hover:underline underline-offset-4 disabled:opacity-50"
            >
              <CheckCheck className="size-3.5" aria-hidden />
              {pending ? "Marking…" : "Mark all read"}
            </button>
          )}
        </div>

        <div className={cn("max-h-[min(60vh,380px)] overflow-y-auto", notifications.length && "divide-y divide-line")}>
          {notifications.length ? (
            notifications.map((n) => (
              <NotificationItem key={n.id} notification={n} compact onDone={() => setOpen(false)} />
            ))
          ) : (
            <div className="flex flex-col items-center text-center gap-2 px-6 py-10">
              <span className="grid place-items-center size-10 rounded-card bg-sunken text-ink-3">
                <Inbox className="size-4.5" aria-hidden />
              </span>
              <p className="text-[13.5px] font-medium text-ink">You&apos;re all caught up</p>
              <p className="text-[12.5px] text-ink-3 max-w-[30ch]">
                Trades, funding, security events and rewards will appear here.
              </p>
            </div>
          )}
        </div>

        <div className="border-t border-line">
          <Link
            href="/app/notifications"
            onClick={() => setOpen(false)}
            className="block px-3 py-2.5 text-[13px] text-accent hover:bg-sunken transition-colors text-center"
          >
            See all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
