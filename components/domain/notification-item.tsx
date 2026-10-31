"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CandlestickChart, Wallet, ShieldCheck, Megaphone, Trophy, Gift, Info, Check, Dot,
} from "lucide-react";
import { markRead, markUnread } from "@/lib/notifications/actions";
import type { Channel, NotificationView } from "@/lib/notifications/channels";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

/** Channel identity is an icon AND a label — never colour alone. */
export const CHANNEL_ICON: Record<Channel, typeof Info> = {
  TRADING: CandlestickChart,
  FUNDING: Wallet,
  SECURITY: ShieldCheck,
  PROMOTION: Megaphone,
  COMPETITION: Trophy,
  REWARD: Gift,
  SYSTEM: Info,
};

const CHANNEL_TONE: Record<Channel, string> = {
  TRADING: "bg-accent-soft text-accent",
  FUNDING: "bg-pos-soft text-pos",
  SECURITY: "bg-warn-soft text-warn",
  PROMOTION: "bg-sunken text-ink-3",
  COMPETITION: "bg-sunken text-ink-3",
  REWARD: "bg-sunken text-ink-3",
  SYSTEM: "bg-sunken text-ink-3",
};

/**
 * One notification.
 *
 * Opening the tray does NOT mark everything read — that destroys the "what is
 * new" signal the tray exists to carry. A row is marked read when you act on
 * it, or explicitly.
 */
export function NotificationItem({
  notification: n,
  onDone,
  compact,
}: {
  notification: NotificationView;
  onDone?: () => void;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const Icon = CHANNEL_ICON[n.channel];
  const unread = !n.readAt;

  const act = (fn: () => Promise<unknown>) =>
    startTransition(async () => {
      await fn();
      router.refresh();
    });

  const body = (
    <>
      <span className={cn("grid place-items-center rounded-control shrink-0 mt-0.5", CHANNEL_TONE[n.channel], compact ? "size-7" : "size-8")}>
        <Icon className={compact ? "size-3.5" : "size-4"} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className={cn("block truncate", compact ? "text-[13px]" : "text-[13.5px]", unread ? "font-medium text-ink" : "text-ink-2")}>
            {n.title}
          </span>
          {unread && <span className="size-1.5 rounded-full bg-accent shrink-0" aria-label="Unread" />}
        </span>
        <span className={cn("block text-ink-3 mt-0.5", compact ? "text-[11.5px] line-clamp-1" : "text-[12.5px] line-clamp-2")}>
          {n.body}
        </span>
        <span className="block text-[11px] text-ink-4 mt-1">
          <RelativeTime at={n.createdAt} />
        </span>
      </span>
    </>
  );

  return (
    <div
      className={cn(
        "group flex gap-3 px-3 py-2.5 transition-colors",
        unread ? "bg-accent-soft/25" : "hover:bg-sunken/60",
      )}
    >
      {n.actionUrl ? (
        <Link
          href={n.actionUrl}
          onClick={() => { if (unread) void markRead(n.id); onDone?.(); }}
          className="flex gap-3 flex-1 min-w-0 text-left"
        >
          {body}
        </Link>
      ) : (
        <div className="flex gap-3 flex-1 min-w-0">{body}</div>
      )}

      {!compact && (
        <button
          type="button"
          disabled={pending}
          onClick={() => act(() => (unread ? markRead(n.id) : markUnread(n.id)))}
          aria-label={unread ? "Mark as read" : "Mark as unread"}
          title={unread ? "Mark as read" : "Mark as unread"}
          className="self-start shrink-0 grid place-items-center size-7 rounded-control text-ink-4 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-sunken hover:text-ink transition-opacity"
        >
          {unread ? <Check className="size-3.5" aria-hidden /> : <Dot className="size-4" aria-hidden />}
        </button>
      )}
    </div>
  );
}
