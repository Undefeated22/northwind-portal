"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, Trophy, Gift } from "lucide-react";
import { joinCompetition, redeemReward, enrolPromotion, type EngagementResult } from "@/lib/engagement/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

function useAction() {
  const router = useRouter();
  const [result, setResult] = React.useState<EngagementResult | null>(null);
  const [pending, startTransition] = React.useTransition();
  const run = (fn: () => Promise<EngagementResult>) =>
    startTransition(async () => {
      setResult(null);
      const r = await fn();
      setResult(r);
      if (r.ok) router.refresh();
    });
  return { result, pending, run };
}

function Msg({ result }: { result: EngagementResult | null }) {
  if (!result) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
      {result.ok && <Check className="size-3.5" aria-hidden />}
      {result.ok ? result.message : result.error}
    </span>
  );
}

export function JoinCompetitionButton({
  slug, accounts,
}: {
  slug: string;
  accounts: { id: string; number: string; nickname: string }[];
}) {
  const { result, pending, run } = useAction();
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");

  if (!accounts.length) {
    return <p className="text-[13px] text-ink-3">Open a live account to enter.</p>;
  }

  return (
    <div className="flex flex-col gap-2 items-start">
      {accounts.length > 1 && (
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          aria-label="Account to enter with"
          className="h-9 px-2.5 rounded-control border border-line-2 bg-surface text-[13px] text-ink outline-none focus:border-accent"
        >
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.nickname} · #{a.number}</option>)}
        </select>
      )}
      <Button variant="primary" size="lg" disabled={pending} onClick={() => run(() => joinCompetition(slug, accountId))}>
        <Trophy aria-hidden /> {pending ? "Entering…" : "Join competition"}
      </Button>
      <Msg result={result} />
    </div>
  );
}

export function RedeemButton({
  rewardId, label, disabled,
}: {
  rewardId: string;
  label: string;
  disabled: boolean;
}) {
  const { result, pending, run } = useAction();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant={disabled ? "secondary" : "primary"}
        size="sm"
        disabled={disabled || pending}
        onClick={() => run(() => redeemReward(rewardId))}
      >
        {pending ? "Redeeming…" : label}
      </Button>
      <Msg result={result} />
    </div>
  );
}

export function OptInButton({ promotionId }: { promotionId: string }) {
  const { result, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-1.5 items-start">
      <Button variant="primary" size="md" disabled={pending} onClick={() => run(() => enrolPromotion(promotionId))}>
        <Gift aria-hidden /> {pending ? "Opting in…" : "Opt in"}
      </Button>
      <Msg result={result} />
    </div>
  );
}
