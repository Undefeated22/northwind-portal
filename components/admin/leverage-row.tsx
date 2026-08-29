"use client";

import * as React from "react";
import { ArrowRight, TrendingUp, TrendingDown } from "lucide-react";
import { decideLeverage, type ActionResult } from "@/lib/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

type R = {
  id: string; originalLeverage: number; requestedLeverage: number;
  submittedAt: Date; reason: string | null;
  user: { email: string; profile: { displayName: string | null } | null };
  account: { number: string; nickname: string };
};

export function LeverageRow({ request: r, canDecide }: { request: R; canDecide: boolean }) {
  const [reason, setReason] = React.useState("");
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const increasing = r.requestedLeverage > r.originalLeverage;

  return (
    <div className={cn(
      "rounded-[10px] border bg-surface shadow-e1 px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-2.5",
      increasing ? "border-warn/40" : "border-line",
    )}>
      <div className="min-w-[170px] flex-1">
        <p className="text-[13px] text-ink">{r.user.profile?.displayName ?? r.user.email}</p>
        <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
          {r.account.nickname} · #{r.account.number} · <RelativeTime at={r.submittedAt} />
        </p>
      </div>

      {/* Direction of risk, not just two numbers. */}
      <div className="flex items-center gap-2 font-[family-name:var(--font-mono)] tabular-nums text-[13px]">
        <span className="text-ink-3">1:{r.originalLeverage}</span>
        <ArrowRight className="size-3.5 text-ink-4" aria-hidden />
        <span className="text-ink font-medium">1:{r.requestedLeverage}</span>
      </div>
      <Badge tone={increasing ? "negative" : "positive"}>
        {increasing ? <TrendingUp className="size-3" aria-hidden /> : <TrendingDown className="size-3" aria-hidden />}
        {increasing ? "More risk" : "Less risk"}
      </Badge>

      {canDecide ? (
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (required to decline)"
            aria-label="Decision reason"
            className="h-8 px-2.5 rounded-[6px] border border-line-2 bg-surface text-[12.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent min-w-[200px]"
          />
          <Button variant="primary" size="sm" disabled={pending}
                  onClick={() => startTransition(async () => setResult(await decideLeverage(r.id, "APPROVE", reason.trim() || undefined)))}>
            Approve
          </Button>
          <Button variant="danger" size="sm" disabled={pending || !reason.trim()}
                  onClick={() => startTransition(async () => setResult(await decideLeverage(r.id, "REJECT", reason.trim())))}>
            Decline
          </Button>
          {result && (
            <span className={cn("text-[12px]", result.ok ? "text-pos" : "text-neg")}>
              {result.ok ? (result.message ?? "Done") : result.error}
            </span>
          )}
        </div>
      ) : (
        <span className="text-[12px] text-ink-3">Read only for your role.</span>
      )}
    </div>
  );
}
