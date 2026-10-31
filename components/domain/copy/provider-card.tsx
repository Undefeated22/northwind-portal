import Link from "next/link";
import { ArrowRight, TriangleAlert, Users, Check } from "lucide-react";
import { Sparkline } from "@/components/data/sparkline";
import { Badge } from "@/components/ui/badge";
import { riskBand, RISK_LABEL, RISK_TONE, drawdownWarning, bpsToPct } from "@/lib/copy/risk";
import type { ProviderCard as Card } from "@/lib/copy/queries";
import { cn } from "@/lib/cn";

/**
 * Return and risk carry the same visual weight.
 *
 * The reference gave return a large green number and put max drawdown in the
 * same small grey type as everything else — so a strategy that had very nearly
 * gone to zero read as the best on the page. Here the two sit side by side, the
 * risk band is a pill you cannot miss, and a deep drawdown gets a sentence
 * saying what it actually means.
 */
export function ProviderCard({
  provider,
  followed,
  domain,
}: {
  provider: Card;
  followed: boolean;
  /** Shared y-range so sparklines across the grid are comparable. */
  domain?: [number, number];
}) {
  const band = riskBand(provider.riskScore);
  const warning = drawdownWarning(provider.maxDrawdownBps);

  return (
    <article className="flex flex-col rounded-card border border-line bg-surface shadow-e1 overflow-hidden hover:border-line-2 transition-colors">
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <span
          className="grid place-items-center size-9 rounded-control bg-sunken text-ink-2 text-[13px] font-semibold shrink-0"
          aria-hidden
        >
          {provider.displayName.split(" ").map((w) => w[0]).join("").slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[14.5px] font-semibold text-ink truncate">{provider.displayName}</h3>
          <p className="text-[11.5px] text-ink-3">
            {provider.daysActive} days · {provider.tradeCount.toLocaleString("en-US")} trades
          </p>
        </div>
        {followed && (
          <Badge tone="positive"><Check className="size-3" aria-hidden /> Following</Badge>
        )}
      </div>

      {/* The pairing. Neither number is allowed to appear without the other. */}
      <div className="grid grid-cols-2 gap-px bg-line mx-4 rounded-control overflow-hidden">
        <div className="bg-surface px-3 py-2.5">
          <p className="label !text-[9.5px]">Return</p>
          <p className={cn(
            "text-[17px] font-semibold font-[family-name:var(--font-mono)] tabular-nums mt-0.5",
            provider.returnBps >= 0 ? "text-pos" : "text-neg",
          )}>
            {bpsToPct(provider.returnBps, provider.returnBps > 100_000 ? 0 : 1)}
          </p>
        </div>
        <div className="bg-surface px-3 py-2.5">
          <p className="label !text-[9.5px]">Max drawdown</p>
          <p className="text-[17px] font-semibold font-[family-name:var(--font-mono)] tabular-nums text-neg mt-0.5">
            −{bpsToPct(provider.maxDrawdownBps, 1)}
          </p>
        </div>
      </div>

      <div className="px-4 pt-3 flex items-center justify-between gap-3">
        <Badge tone={RISK_TONE[band]}>{RISK_LABEL[band]} · {provider.riskScore}/100</Badge>
        <Sparkline
          data={provider.equityCurve}
          domain={domain}
          width={92}
          height={26}
          tone="neutral"
          label={`${provider.displayName} equity curve`}
        />
      </div>

      {warning && (
        <div className="mx-4 mt-3 flex gap-2 rounded-control bg-neg-soft px-2.5 py-2">
          <TriangleAlert className="size-3.5 text-neg shrink-0 mt-0.5" aria-hidden />
          <p className="text-[11.5px] text-ink-2 leading-snug">{warning}</p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 px-4 py-3 text-[12px]">
        <Row k="Risk-adjusted" v={`${(provider.recoveryBps / 10_000).toFixed(2)}×`} hint="Return per unit of drawdown" />
        <Row k="Consistency" v={bpsToPct(provider.consistencyBps, 0)} />
        <Row k="Win rate" v={bpsToPct(provider.winRateBps, 0)} />
        <Row k="Fee" v={bpsToPct(provider.feeBps, 0)} />
      </dl>

      <div className="mt-auto flex items-center gap-2 px-4 py-3 border-t border-line bg-sunken/60">
        <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
          <Users className="size-3.5" aria-hidden />
          {provider.followerCount.toLocaleString("en-US")}
        </span>
        <Link
          href={`/app/copy/${provider.slug}`}
          className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-accent hover:underline underline-offset-4"
        >
          View details <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </div>
    </article>
  );
}

function Row({ k, v, hint }: { k: string; v: string; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-2" title={hint}>
      <dt className="text-ink-3">{k}</dt>
      <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{v}</dd>
    </div>
  );
}
