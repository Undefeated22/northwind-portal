"use client";

import * as React from "react";
import { MessageSquare, Send, AlertCircle } from "lucide-react";
import { openChat, sendChat, pollChat, type ChatState } from "@/lib/support/chat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

/**
 * Chat with the support team.
 *
 * There is no agent-presence indicator and no typing dots, because there is no
 * presence signal to base them on — a green "online" light nobody is behind is
 * the kind of thing this codebase removes rather than adds. What it does say is
 * true: a person answers, from the same queue as every ticket, and the thread
 * shows exactly who replied and when.
 *
 * Replies arrive by polling. Sockets would be the production answer; polling is
 * honest about the delay rather than pretending to be instant.
 */
export function SupportChat() {
  const [state, setState] = React.useState<ChatState | null>(null);
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  const endRef = React.useRef<HTMLDivElement>(null);

  const open = () =>
    start(async () => {
      setError(null);
      const r = await openChat();
      if (r.ok) setState(r.state);
      else setError(r.error);
    });

  const send = () =>
    start(async () => {
      setError(null);
      const r = await sendChat(draft);
      if (!r.ok) return setError(r.error);
      setState(r.state);
      setDraft("");
    });

  // Poll only while a conversation is open and the tab is visible: a background
  // tab polling forever is a request every few seconds for nobody's benefit.
  React.useEffect(() => {
    if (!state) return;
    const id = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void pollChat().then((r) => { if (r.ok) setState(r.state); });
    }, 5_000);
    return () => clearInterval(id);
  }, [state]);

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [state?.messages.length]);

  if (!state) {
    return (
      <div className="flex flex-col gap-2">
        <Button variant="secondary" size="sm" className="w-fit" disabled={pending} onClick={open}>
          <MessageSquare aria-hidden /> {pending ? "Opening…" : "Start chat"}
        </Button>
        {error && <Err error={error} />}
      </div>
    );
  }

  const awaitingReply =
    state.messages.length > 0 && !state.messages[state.messages.length - 1].isStaff;

  return (
    <div className="flex flex-col gap-2 rounded-control border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <span className="font-[family-name:var(--font-mono)] text-[11.5px] text-ink-3">{state.reference}</span>
        <Badge tone={state.closed ? "neutral" : "positive"}>{state.closed ? "Closed" : "Open"}</Badge>
        {awaitingReply && <span className="text-[11.5px] text-ink-3">Waiting for a reply</span>}
      </div>

      <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto" role="log" aria-live="polite">
        {state.messages.length === 0 && (
          <p className="text-[12.5px] text-ink-3">
            Say what you need. A person from the support team answers here — usually within a few hours
            during market days.
          </p>
        )}
        {state.messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "rounded-control px-3 py-2 max-w-[85%]",
              m.isStaff ? "bg-sunken self-start" : "bg-accent-soft self-end",
            )}
          >
            <p className="text-[11px] text-ink-3">
              {m.isStaff ? (m.author ?? "Support") : "You"} · <RelativeTime at={m.at} />
            </p>
            <p className="text-[13px] text-ink mt-0.5 whitespace-pre-wrap">{m.body}</p>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {!state.closed && (
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (draft.trim()) send(); }
            }}
            rows={2} maxLength={2000} placeholder="Type a message…"
            aria-label="Message the support team"
            className="flex-1 rounded-control border border-line-2 bg-surface px-2.5 py-1.5 text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent resize-none"
          />
          <Button variant="primary" size="md" disabled={pending || !draft.trim()} onClick={send}>
            <Send aria-hidden /> {pending ? "…" : "Send"}
          </Button>
        </div>
      )}
      {error && <Err error={error} />}
    </div>
  );
}

function Err({ error }: { error: string }) {
  return (
    <p className="flex items-start gap-1.5 text-[12px] text-neg">
      <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden /> {error}
    </p>
  );
}
