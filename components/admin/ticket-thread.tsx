"use client";

import * as React from "react";
import { replyToTicket, type ActionResult } from "@/lib/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

type T = {
  id: string; reference: string; subject: string; category: string;
  priority: string; status: string; createdAt: Date; closedAt: Date | null;
  user: { email: string; profile: { displayName: string | null } | null };
  messages: { id: string; body: string; isStaff: boolean; createdAt: Date }[];
};

const PRIORITY = { LOW: "neutral", NORMAL: "neutral", HIGH: "warning", URGENT: "negative" } as const;
const STATUS = { OPEN: "accent", IN_PROGRESS: "warning", WAITING_ON_CLIENT: "warning", RESOLVED: "positive", CLOSED: "neutral" } as const;

export function TicketThread({ ticket: t, canReply }: { ticket: T; canReply: boolean }) {
  const [body, setBody] = React.useState("");
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const send = (close: boolean) =>
    startTransition(async () => {
      setResult(null);
      const r = await replyToTicket(t.id, body, close);
      setResult(r);
      if (r.ok) setBody("");
    });

  return (
    <article className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-line">
        <div className="min-w-[220px] flex-1">
          <p className="text-[14px] font-medium text-ink">{t.subject}</p>
          <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
            {t.reference} · {t.category} · {t.user.profile?.displayName ?? t.user.email} · <RelativeTime at={t.createdAt} />
          </p>
        </div>
        <Badge tone={PRIORITY[t.priority as keyof typeof PRIORITY]}>{t.priority.toLowerCase()}</Badge>
        <Badge tone={STATUS[t.status as keyof typeof STATUS]}>{t.status.toLowerCase().replace(/_/g, " ")}</Badge>
      </div>

      <ol className="p-4 flex flex-col gap-2.5 max-h-[280px] overflow-y-auto">
        {t.messages.map((m) => (
          <li key={m.id} className={cn(
            "rounded-control px-3.5 py-2.5 max-w-[85%]",
            m.isStaff ? "bg-accent-soft ml-auto" : "bg-sunken border border-line",
          )}>
            <p className="text-[11px] text-ink-3 mb-1">
              {m.isStaff ? "Staff" : "Client"} · {formatDateTime(m.createdAt)}
            </p>
            <p className="text-[13px] text-ink-2 leading-relaxed">{m.body}</p>
          </li>
        ))}
      </ol>

      {canReply && (
        <div className="px-4 pb-4 flex flex-col gap-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            placeholder="Reply to the client…"
            aria-label={`Reply to ${t.reference}`}
            className="w-full rounded-control border border-line-2 bg-surface px-3 py-2 text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent resize-y"
          />
          <div className="flex items-center gap-2">
            <Button variant="primary" size="md" disabled={pending || !body.trim()} onClick={() => send(false)}>
              Send reply
            </Button>
            <Button variant="secondary" size="md" disabled={pending} onClick={() => send(true)}>
              {body.trim() ? "Send and resolve" : "Resolve"}
            </Button>
            {result && (
              <span className={cn("text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
                {result.ok ? (result.message ?? "Done") : result.error}
              </span>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
