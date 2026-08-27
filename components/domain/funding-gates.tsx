"use client";

import * as React from "react";
import { ArrowRight, ArrowLeftRight, Wallet } from "lucide-react";
import { ASSETS, type Asset } from "@/lib/demo/funding";
import { AssetCard } from "./asset-card";
import { StepRail } from "./step-rail";
import { EmptyState } from "@/components/ui/states";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import type { FundableAccount } from "./deposit-flow";

/**
 * Presentational only. Eligibility is decided by `requireFundingEligible()` on
 * the server before these ever render — see the pages under app/app/funding.
 */

const money = (minor: bigint, scale: number) =>
  (Number(minor) / 10 ** scale).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function WithdrawFlow({ accounts }: { accounts: (FundableAccount & { freeMarginMinor: bigint })[] }) {
  const [asset, setAsset] = React.useState<Asset | null>(null);
  const withdrawable = accounts.reduce((n, a) => n + a.freeMarginMinor, 0n);

  if (!accounts.length || withdrawable <= 0n) {
    return (
      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        <EmptyState
          icon={Wallet}
          title="Nothing available to withdraw"
          description="Withdrawals are paid from free margin. Fund an account and close any open positions to free up margin."
          action={<LinkButton href="/app/funding/deposit" variant="primary" size="lg">Make a deposit</LinkButton>}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <StepRail steps={["Asset", "Network", "Destination", "Amount", "Confirm"]} current={asset ? 1 : 0} />
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">Choose an asset</h2>
        <p className="text-[12.5px] text-ink-3">
          Available to withdraw{" "}
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
            {money(withdrawable, 2)} USD
          </span>
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ASSETS.map((a) => (
          <AssetCard key={a.id} asset={a} mode="withdraw" selected={asset?.id === a.id} onSelect={() => setAsset(a)} />
        ))}
      </div>
      {asset && (
        <div className="bg-surface border border-line rounded-[10px] shadow-e1 p-4 flex items-center justify-between gap-4 flex-wrap">
          <p className="text-[13px] text-ink-2">
            The remaining withdrawal steps — network, destination address, amount with fee breakdown, and the
            security confirmation — are built in phase 04.
          </p>
          <Badge tone="demo">Phase 04</Badge>
        </div>
      )}
    </div>
  );
}

export function TransferForm({
  accounts,
}: {
  accounts: (FundableAccount & { freeMarginMinor: bigint })[];
}) {
  const [fromId, setFromId] = React.useState(accounts[0]?.id ?? "");
  const [toId, setToId] = React.useState(accounts[1]?.id ?? "");
  const [amount, setAmount] = React.useState("");

  if (accounts.length < 2) {
    return (
      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        <EmptyState
          icon={ArrowLeftRight}
          title="You need a second account to transfer"
          description="Internal transfers move funds between two of your own trading accounts."
          action={<LinkButton href="/app/accounts/new" variant="primary" size="lg">Open another account</LinkButton>}
        />
      </div>
    );
  }

  const from = accounts.find((a) => a.id === fromId)!;
  const to = accounts.find((a) => a.id === toId)!;
  const freeMajor = Number(from.freeMarginMinor) / 10 ** from.scale;
  const value = Number(amount) || 0;
  const overdrawn = value > freeMajor;
  const valid = value > 0 && !overdrawn && fromId !== toId;

  const swap = () => { setFromId(toId); setToId(fromId); };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
      <div className="bg-surface border border-line rounded-[10px] shadow-e1 p-4 flex flex-col gap-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_auto_1fr] lg:items-end">
          <Side label="From" accounts={accounts} value={fromId} onChange={setFromId} account={from}
                resulting={valid ? from.freeMarginMinor - BigInt(Math.round(value * 10 ** from.scale)) : undefined} />

          <div className="flex lg:flex-col items-center justify-center lg:pb-8">
            <Button variant="secondary" size="icon" onClick={swap} aria-label="Swap accounts" className="rounded-full">
              <ArrowLeftRight className="lg:rotate-90" aria-hidden />
            </Button>
          </div>

          <Side label="To" accounts={accounts} value={toId} onChange={setToId} account={to} positive
                resulting={valid ? to.balanceMinor + BigInt(Math.round(value * 10 ** to.scale)) : undefined} />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="tx-amount" className="label">Amount</label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                aria-invalid={overdrawn}
                aria-describedby={overdrawn ? "tx-error" : undefined}
                className={cn(
                  "w-full h-11 pl-3 pr-14 rounded-[6px] border bg-surface text-[16px] text-ink outline-none",
                  "font-[family-name:var(--font-mono)] tabular-nums placeholder:text-ink-4 transition-colors",
                  overdrawn ? "border-neg" : "border-line-2 focus:border-accent",
                )}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">{from.currency}</span>
            </div>
            <Button variant="secondary" size="md" onClick={() => setAmount(String(freeMajor))}>Max</Button>
          </div>
          {overdrawn && (
            <p id="tx-error" className="text-[12.5px] text-neg">
              That&apos;s more than the free margin on {from.nickname}. The most you can move is{" "}
              {money(from.freeMarginMinor, from.scale)} {from.currency}.
            </p>
          )}
        </div>

        <dl className="flex flex-col gap-1.5 text-[13px] pt-1 border-t border-line">
          <div className="flex justify-between pt-2.5"><dt className="text-ink-3">Transfer fee</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">0.00 {from.currency}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-3">Exchange rate</dt><dd className="text-ink-2">{from.currency === to.currency ? "Same currency — 1.0000" : "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-3">Arrives</dt><dd className="text-ink-2">Immediately</dd></div>
        </dl>

        <Button variant="primary" size="lg" disabled={!valid} className="w-full">
          {valid ? `Transfer ${value.toLocaleString("en-US", { minimumFractionDigits: 2 })} ${from.currency}` : "Enter an amount"}
          <ArrowRight aria-hidden />
        </Button>
      </div>

      <aside className="bg-surface border border-line rounded-[10px] shadow-e1 p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-ink">Internal transfer</h3>
          <Badge tone="demo">Simulated</Badge>
        </div>
        <p className="text-[12.5px] text-ink-3 leading-relaxed">
          Moves settled funds between two of your own accounts. Free margin is the limit — funds backing an open
          position can&apos;t be moved until the position closes.
        </p>
      </aside>
    </div>
  );
}

function Side({
  label, accounts, value, onChange, account, resulting, positive,
}: {
  label: string;
  accounts: (FundableAccount & { freeMarginMinor: bigint })[];
  value: string;
  onChange: (v: string) => void;
  account: FundableAccount & { freeMarginMinor: bigint };
  resulting?: bigint;
  positive?: boolean;
}) {
  const id = `side-${label.toLowerCase()}`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="label">{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-11 px-3 rounded-[6px] border border-line-2 bg-surface text-[14px] text-ink outline-none focus:border-accent transition-colors"
      >
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>{a.nickname} · #{a.number}</option>
        ))}
      </select>
      {/* Available balance was missing entirely from the reference's transfer form */}
      <dl className="text-[12.5px] flex flex-col gap-0.5 px-0.5">
        <div className="flex justify-between">
          <dt className="text-ink-3">{label === "From" ? "Free margin" : "Balance"}</dt>
          <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
            {money(label === "From" ? account.freeMarginMinor : account.balanceMinor, account.scale)} {account.currency}
          </dd>
        </div>
        {resulting !== undefined && (
          <div className="flex justify-between">
            <dt className="text-ink-3">After transfer</dt>
            <dd className={cn("font-[family-name:var(--font-mono)] tabular-nums font-medium", positive ? "text-pos" : "text-ink")}>
              {money(resulting, account.scale)} {account.currency}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}
