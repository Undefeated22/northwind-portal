"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { createTicket, replyToOwnTicket, type SupportResult } from "@/lib/support/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const CATEGORIES = ["Funding", "Trading", "Verification", "Platform", "Other"] as const;

export function NewTicketButton() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [subject, setSubject] = React.useState("");
  const [category, setCategory] = React.useState<(typeof CATEGORIES)[number]>("Funding");
  const [priority, setPriority] = React.useState<"LOW" | "NORMAL" | "HIGH">("NORMAL");
  const [body, setBody] = React.useState("");
  const [result, setResult] = React.useState<SupportResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  if (!open) {
    return <Button variant="primary" size="md" onClick={() => setOpen(true)}><Plus aria-hidden /> New ticket</Button>;
  }

  return (
    <div className="w-full rounded-card border border-line bg-surface p-4 shadow-e1 flex flex-col gap-3">
      <h2 className="text-[15px] font-semibold text-ink">Open a ticket</h2>

      <input
        value={subject}
        onChange={(e) => setSubject(e.target.value)}
        placeholder="Subject"
        aria-label="Subject"
        className="h-10 px-3 rounded-control border border-line-2 bg-surface text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent"
      />

      <div className="grid gap-2 sm:grid-cols-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as typeof category)}
          aria-label="Category"
          className="h-10 px-3 rounded-control border border-line-2 bg-surface text-[13.5px] text-ink outline-none focus:border-accent"
        >
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as typeof priority)}
          aria-label="Priority"
          className="h-10 px-3 rounded-control border border-line-2 bg-surface text-[13.5px] text-ink outline-none focus:border-accent"
        >
          <option value="LOW">Low</option>
          <option value="NORMAL">Normal</option>
          <option value="HIGH">High — something is blocked</option>
        </select>
      </div>

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={4}
        placeholder="What happened? Include a reference number if you have one."
        aria-label="Message"
        className="rounded-control border border-line-2 bg-surface px-3 py-2 text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent resize-y"
      />

      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="md"
          disabled={pending || subject.trim().length < 5 || body.trim().length < 10}
          onClick={() =>
            startTransition(async () => {
              setResult(null);
              const r = await createTicket({ subject, category, priority, body });
              setResult(r);
              if (r.ok) { setOpen(false); setSubject(""); setBody(""); router.refresh(); }
            })
          }
        >
          {pending ? "Sending…" : "Open ticket"}
        </Button>
        <Button variant="quiet" size="md" onClick={() => setOpen(false)}>Cancel</Button>
        {result && !result.ok && <span className="text-[12.5px] text-neg">{result.error}</span>}
      </div>
    </div>
  );
}

export function TicketReply({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const [body, setBody] = React.useState("");
  const [result, setResult] = React.useState<SupportResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write a reply…"
          aria-label="Reply"
          className="flex-1 h-[var(--control-h)] px-3 rounded-control border border-line-2 bg-surface text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent"
        />
        <Button
          variant="primary"
          size="md"
          disabled={pending || body.trim().length < 2}
          onClick={() =>
            startTransition(async () => {
              setResult(null);
              const r = await replyToOwnTicket(ticketId, body);
              setResult(r);
              if (r.ok) { setBody(""); router.refresh(); }
            })
          }
        >
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
      {result && (
        <span className={cn("inline-flex items-center gap-1.5 text-[12px]", result.ok ? "text-pos" : "text-neg")}>
          {result.ok ? <><Check className="size-3" aria-hidden /> Reply sent</> : result.error}
        </span>
      )}
    </div>
  );
}
