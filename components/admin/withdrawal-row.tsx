"use client";

import * as React from "react";
import { Users2, ShieldCheck, TriangleAlert } from "lucide-react";
import { decideWithdrawal, type ActionResult } from "@/lib/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

type W = {
  id: string; asset: string; network: string; destinationAddress: string;
  amountMinor: string; feeMinor: string; currency: string; scale: number; status: string;
  securityConfirmedAt: Date | null; createdAt: Date;
  user: { id: string; email: string; profile: { displayName: string | null } | null };
  account: { number: string; nickname: string };
  firstApproverName: string | null;
  isOwnFirstApproval: boolean;
  needsTwo: boolean;
};

const money = (minor: string, scale: number) =>
  (Number(minor) / 10 ** scale).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Four-eyes, made visible.
 *
 * Above the threshold a payout needs two different approvers, and the person
 * who gave the first cannot give the second. The button says which stage it is
 * at rather than leaving the operator to work it out.
 */
export function WithdrawalRow({ withdrawal: w, canApprove, canSecond }: { withdrawal: W; canApprove: boolean; canSecond: boolean }) {
  const [reason, setReason] = React.useState("");
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const run = (outcome: "APPROVE" | "REJECT") =>
    startTransition(async () => {
      setResult(null);
      setResult(await decideWithdrawal(w.id, outcome, reason.trim() || undefined));
    });

  const awaitingSecond = w.needsTwo && !!w.firstApproverName;
  const blocked = awaitingSecond && (w.isOwnFirstApproval || !canSecond);

  return (
    <article className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 border-b border-line">
        <div className="min-w-[180px]">
          <p className="text-[19px] font-semibold font-[family-name:var(--font-mono)] tabular-nums text-ink leading-none">
            {money(w.amountMinor, w.scale)} <span className="text-[13px] font-normal text-ink-3">{w.currency}</span>
          </p>
          <p className="text-[11.5px] text-ink-3 mt-1">
            fee {money(w.feeMinor, w.scale)} · {w.asset} on {w.network}
          </p>
        </div>

        <div className="min-w-[160px] flex-1">
          <p className="text-[13px] text-ink">{w.user.profile?.displayName ?? w.user.email}</p>
          <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
            {w.account.nickname} · #{w.account.number} · <RelativeTime at={w.createdAt} />
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {w.needsTwo && <Badge tone="warning"><Users2 className="size-3" aria-hidden /> Four-eyes</Badge>}
          {w.securityConfirmedAt
            ? <Badge tone="positive"><ShieldCheck className="size-3" aria-hidden /> 2FA confirmed</Badge>
            : <Badge tone="negative">No 2FA</Badge>}
          <Badge tone="neutral">{w.status.toLowerCase().replace(/_/g, " ")}</Badge>
        </div>
      </div>

      <div className="px-4 py-2 border-b border-line bg-sunken/40">
        <p className="label mb-0.5">Destination</p>
        <code className="text-[11.5px] font-[family-name:var(--font-mono)] text-ink-2 break-all">{w.destinationAddress}</code>
      </div>

      {awaitingSecond && (
        <div className={cn(
          "flex gap-2.5 px-4 py-2.5",
          blocked ? "bg-warn-soft" : "bg-accent-soft",
        )}>
          <TriangleAlert className={cn("size-4 shrink-0 mt-0.5", blocked ? "text-warn" : "text-accent")} aria-hidden />
          <p className="text-[12.5px] text-ink-2">
            {w.isOwnFirstApproval
              ? `You gave the first approval. The second must come from someone else.`
              : !canSecond
                ? `First approved by ${w.firstApproverName}. Your role cannot give the second approval.`
                : `First approved by ${w.firstApproverName}. Your approval will release this payout.`}
          </p>
        </div>
      )}

      {canApprove ? (
        <div className="px-4 py-3 flex flex-col gap-2.5">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason — required to reject, shown to the client"
            aria-label="Rejection reason"
            className="w-full h-[var(--control-h)] px-3 rounded-control border border-line-2 bg-surface text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" disabled={pending || blocked} onClick={() => run("APPROVE")}>
              {awaitingSecond ? "Give second approval and release" : w.needsTwo ? "Give first approval" : "Approve and release"}
            </Button>
            <Button variant="danger" size="md" disabled={pending || !reason.trim()} onClick={() => run("REJECT")}>
              Reject
            </Button>
            {result && (
              <span className={cn("text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
                {result.ok ? (result.message ?? "Done") : result.error}
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="px-4 py-2.5 text-[12.5px] text-ink-3">Your role can view payouts but not release them.</p>
      )}
    </article>
  );
}
