"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, TriangleAlert } from "lucide-react";
import { followProvider, unfollowProvider, type CopyResult } from "@/lib/copy/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type Account = { id: string; number: string; nickname: string };

/**
 * Starting to copy commits capital to someone else's decisions, so an
 * extreme-risk strategy requires an explicit acknowledgement — checked on the
 * server too, not just here.
 */
export function CopyControls({
  slug, accounts, isFollowing, extremeRisk, maxDrawdownPct,
}: {
  slug: string;
  accounts: Account[];
  isFollowing: boolean;
  extremeRisk: boolean;
  maxDrawdownPct: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [ack, setAck] = React.useState(false);
  const [result, setResult] = React.useState<CopyResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const run = (fn: () => Promise<CopyResult>) =>
    startTransition(async () => {
      setResult(null);
      const r = await fn();
      setResult(r);
      if (r.ok) { setOpen(false); router.refresh(); }
    });

  if (isFollowing) {
    return (
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="md" disabled={pending} onClick={() => run(() => unfollowProvider(slug))}>
          {pending ? "Stopping…" : "Stop copying"}
        </Button>
        {result && <Msg result={result} />}
      </div>
    );
  }

  if (!accounts.length) {
    return <p className="text-[13px] text-ink-3">Open a live account to copy a strategy.</p>;
  }

  if (!open) {
    return (
      <div className="flex items-center gap-2">
        <Button variant="primary" size="md" onClick={() => setOpen(true)}>Copy this strategy</Button>
        {result && <Msg result={result} />}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-e1 min-w-[300px]">
      <label htmlFor="copy-account" className="label">Copy onto</label>
      <select
        id="copy-account"
        value={accountId}
        onChange={(e) => setAccountId(e.target.value)}
        className="h-10 px-3 rounded-control border border-line-2 bg-surface text-[13.5px] text-ink outline-none focus:border-accent"
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>{a.nickname} · #{a.number}</option>
        ))}
      </select>

      {extremeRisk && (
        <label className="flex items-start gap-2.5 rounded-control bg-neg-soft px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.currentTarget.checked)}
            className="mt-0.5 accent-[var(--neg)]"
          />
          <span className="text-[12.5px] text-ink-2 leading-relaxed">
            <TriangleAlert className="inline size-3.5 text-neg mr-1 -mt-0.5" aria-hidden />
            I understand this strategy has lost <strong className="text-ink">{maxDrawdownPct}</strong> of its
            capital at its worst point, and that copying it exposes mine to the same fall.
          </span>
        </label>
      )}

      <p className="text-[12px] text-ink-3">Copying stops automatically at a 30% drawdown on your account.</p>

      <div className="flex items-center gap-2">
        <Button
          variant="primary"
          size="md"
          disabled={pending || (extremeRisk && !ack)}
          onClick={() => run(() => followProvider(slug, accountId, ack))}
        >
          {pending ? "Starting…" : "Start copying"}
        </Button>
        <Button variant="quiet" size="md" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {result && <Msg result={result} />}
    </div>
  );
}

function Msg({ result }: { result: CopyResult }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
      {result.ok && <Check className="size-3.5" aria-hidden />}
      {result.ok ? result.message : result.error}
    </span>
  );
}
