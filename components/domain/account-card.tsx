import Link from "next/link";
import { ArrowRight, ArrowDownToLine, ArrowLeftRight, CandlestickChart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { DeltaValue } from "@/components/data/figures";
import { formatAmount } from "@/lib/format";

/** The shape `getPortfolio()` returns. Money stays in minor units until display. */
export type AccountView = {
  id: string;
  number: string;
  nickname: string;
  kind: string;
  status: string;
  currency: string;
  leverage: number;
  scale: number;
  platform: string;
  balanceMinor: bigint;
  equityMinor: bigint;
  floatingMinor: bigint;
  usedMarginMinor: bigint;
  freeMarginMinor: bigint;
  openPositions: number;
};

const m = (minor: bigint, scale: number) => formatAmount({ minor, currency: "USD", scale });
const major = (minor: bigint, scale: number) => Number(minor) / 10 ** scale;

export function AccountCard({ account }: { account: AccountView }) {
  const equity = Number(account.equityMinor);
  const marginUse = equity > 0 ? (Number(account.usedMarginMinor) / equity) * 100 : 0;

  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 overflow-hidden flex flex-col
                    hover:border-line-2 transition-colors duration-[120ms]">
      <div className="flex items-start justify-between gap-3 px-4 pt-3.5 pb-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-[14.5px] font-semibold text-ink truncate">{account.nickname}</h3>
            {account.kind === "DEMO" && <Badge tone="demo">Demo</Badge>}
          </div>
          <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)] mt-0.5">
            #{account.number} · {account.platform} · 1:{account.leverage}
          </p>
        </div>
      </div>

      <div className="px-4 pb-3">
        <p className="label">Equity</p>
        <div className="flex items-baseline gap-2.5 mt-0.5">
          <span className="text-[22px] font-semibold tracking-[-0.02em] font-[family-name:var(--font-mono)] tabular-nums text-ink">
            {m(account.equityMinor, account.scale)}
          </span>
          <span className="text-[12px] text-ink-4">{account.currency}</span>
        </div>
        <div className="mt-1">
          <DeltaValue value={major(account.floatingMinor, account.scale)} size="sm" />{" "}
          <span className="text-[11.5px] text-ink-3">floating</span>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 pb-3 text-[12.5px]">
        <div className="flex justify-between"><dt className="text-ink-3">Balance</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{m(account.balanceMinor, account.scale)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-3">Free margin</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{m(account.freeMarginMinor, account.scale)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-3">Used margin</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{m(account.usedMarginMinor, account.scale)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-3">Positions</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{account.openPositions}</dd></div>
      </dl>

      {/* margin use is a risk signal, so it gets a bar rather than a bare number */}
      <div className="px-4 pb-3.5">
        <div className="flex items-center justify-between text-[11px] mb-1">
          <span className="text-ink-3">Margin used</span>
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-3">{marginUse.toFixed(1)}%</span>
        </div>
        <div className="h-1 rounded-full bg-sunken overflow-hidden">
          <div
            className={marginUse > 60 ? "h-full bg-neg" : marginUse > 35 ? "h-full bg-warn" : "h-full bg-accent"}
            style={{ width: `${Math.min(marginUse, 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-auto flex items-center gap-1.5 px-3 py-2.5 border-t border-line bg-sunken/60">
        <LinkButton href="/app/tools/web-trader" size="sm" variant="primary">
          <CandlestickChart aria-hidden /> Trade
        </LinkButton>
        <span className="flex-1" />
        <LinkButton href="/app/funding/deposit" size="sm" variant="secondary" aria-label="Deposit">
          <ArrowDownToLine aria-hidden />
        </LinkButton>
        <LinkButton href="/app/funding/transfer" size="sm" variant="secondary" aria-label="Transfer">
          <ArrowLeftRight aria-hidden />
        </LinkButton>
        <Link
          href={`/app/accounts/${account.id}`}
          className="grid place-items-center h-8 w-8 rounded-[6px] text-ink-3 hover:text-ink hover:bg-sunken"
          aria-label={`View ${account.nickname}`}
        >
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
