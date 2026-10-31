"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { markAllRead } from "@/lib/notifications/actions";
import { CHANNELS, CHANNEL_LABEL, type Channel } from "@/lib/notifications/channels";
import { CHANNEL_ICON } from "./notification-item";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * Filter state lives in the URL, so a filtered view is a link.
 * "Mark all read" respects the current channel — clearing Promotions must not
 * silently clear Security.
 */
export function NotificationFilters({
  channel, unreadOnly, counts, totalUnread,
}: {
  channel: Channel | null;
  unreadOnly: boolean;
  counts: Record<Channel, number>;
  totalUnread: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = React.useTransition();

  const push = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  const clearing = channel ? CHANNEL_LABEL[channel].toLowerCase() : "all";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by channel">
        <Chip active={channel === null} onClick={() => push({ channel: undefined })}>
          All
          {totalUnread > 0 && <Count n={totalUnread} active={channel === null} />}
        </Chip>
        {CHANNELS.map((c) => {
          const Icon = CHANNEL_ICON[c];
          return (
            <Chip key={c} active={channel === c} onClick={() => push({ channel: c })}>
              <Icon className="size-3.5" aria-hidden />
              {CHANNEL_LABEL[c]}
              {counts[c] > 0 && <Count n={counts[c]} active={channel === c} />}
            </Chip>
          );
        })}
      </div>

      <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2 ml-1">
        <input
          type="checkbox"
          checked={unreadOnly}
          onChange={(e) => push({ unread: e.currentTarget.checked ? "1" : undefined })}
          className="accent-[var(--accent)]"
        />
        Unread only
      </label>

      {totalUnread > 0 && (
        <Button
          variant="quiet"
          size="sm"
          disabled={pending}
          className="ml-auto"
          onClick={() => startTransition(async () => {
            await markAllRead(channel ?? undefined);
            router.refresh();
          })}
        >
          <CheckCheck aria-hidden />
          {pending ? "Marking…" : `Mark ${clearing} read`}
        </Button>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 h-8 px-2.5 rounded-control border text-[12.5px] transition-colors",
        active
          ? "border-accent-line bg-accent-soft text-accent font-medium"
          : "border-line bg-surface text-ink-2 hover:border-line-2 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Count({ n, active }: { n: number; active: boolean }) {
  return (
    <span className={cn(
      "min-w-4 h-4 px-1 grid place-items-center rounded-full text-[10px] font-semibold font-[family-name:var(--font-mono)]",
      active ? "bg-accent text-accent-fg" : "bg-sunken text-ink-3",
    )}>
      {n}
    </span>
  );
}
