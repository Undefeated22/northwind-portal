"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ArrowRight, Check, ShieldCheck, TriangleAlert, Wallet, Clock, Info,
} from "lucide-react";
import { ASSETS, formatRail, type Asset, type Network } from "@/lib/demo/funding";
import { quoteWithdrawal, validateAddress, formatAccount, rateMinor, isStable } from "@/lib/funding/withdrawal";
import { submitWithdrawal } from "@/lib/funding/actions";
import { AssetCard } from "./asset-card";
import { StepRail } from "./step-rail";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { cn } from "@/lib/cn";

export type WithdrawAccount = {
  id: string;
  number: string;
  nickname: string;
  currency: string;
  scale: number;
  freeMarginMinor: bigint;
};

const STEPS = ["Asset", "Network", "Destination", "Amount", "Confirm"];

export function WithdrawFlow({ accounts, twoFactorEnrolled }: { accounts: WithdrawAccount[]; twoFactorEnrolled: boolean }) {
  const router = useRouter();
  const [asset, setAsset] = React.useState<Asset | null>(null);
  const [network, setNetwork] = React.useState<Network | null>(null);
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [address, setAddress] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [code, setCode] = React.useState("");
  const [done, setDone] = React.useState<{ reference: string; needsSecondApproval: boolean } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  // The figure shown beside "Available to withdraw" is the SELECTED account's,
  // because that is what the server checks. It used to be every account's free
  // margin added together, which offered a client a total no single withdrawal
  // could draw on.
  const withdrawable = account?.freeMarginMinor ?? 0n;
  const anyFunds = accounts.reduce((n, a) => n + a.freeMarginMinor, 0n);

  // Keyed on every account so a client with one empty account still reaches
  // the picker; the figure shown is the selected account's.
  if (!accounts.length || anyFunds <= 0n) {
    return (
      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        <EmptyState
          icon={Wallet}
          title="Nothing available to withdraw"
          description="Withdrawals are paid from free margin. Fund an account, and close any open positions to release the margin behind them."
          action={<LinkButton href="/app/funding/deposit" variant="primary" size="lg">Make a deposit</LinkButton>}
        />
      </div>
    );
  }

  if (done) return <Submitted result={done} onAgain={() => { setDone(null); setAsset(null); setNetwork(null); setAddress(""); setAmount(""); setCode(""); }} />;

  const addressError = network && address ? validateAddress(address, network.id) : null;
  const amountMinor = amount ? BigInt(Math.round(Number(amount) * 10 ** account.scale)) : 0n;
  const quote = asset && network && amountMinor > 0n
    ? quoteWithdrawal({ amountMinor, freeMarginMinor: account.freeMarginMinor, asset, network })
    : null;

  const step = !asset ? 0 : !network ? 1 : !address || addressError ? 2 : !quote?.ok ? 3 : 4;

  const back = () => {
    setError(null);
    if (code) setCode("");
    else if (amount) setAmount("");
    else if (address) setAddress("");
    else if (network) setNetwork(null);
    else setAsset(null);
  };

  const submit = () =>
    startTransition(async () => {
      setError(null);
      const res = await submitWithdrawal({
        accountId: account.id,
        asset: asset!.id,
        network: network!.id,
        destinationAddress: address.trim(),
        amountMinor: amountMinor.toString(),
        securityCode: code.trim(),
      });
      if (res.ok) { setDone(res); router.refresh(); }
      else setError(res.error);
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <StepRail steps={STEPS} current={step} />
        {step > 0 && (
          <Button variant="quiet" size="sm" onClick={back}><ArrowLeft aria-hidden /> Back</Button>
        )}
      </div>

      {step === 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-ink">Choose an asset</h2>
            <p className="text-[12.5px] text-ink-3">
              Available to withdraw{" "}
              <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                {formatAccount(withdrawable, account.currency)}
              </span>
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {ASSETS.map((a) => (
              <AssetCard key={a.id} asset={a} mode="withdraw" selected={asset?.id === a.id} onSelect={() => setAsset(a)} />
            ))}
          </div>
        </section>
      )}

      {step === 1 && asset && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Choose a network for {asset.id}</h2>
          <p className="text-[13px] text-ink-3 -mt-1.5">
            The destination wallet must support this network. A payout sent on the wrong one cannot be recovered.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {asset.networks.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setNetwork(n)}
                className="text-left rounded-[10px] border border-line bg-surface p-3.5 shadow-e1 hover:border-line-2 transition-colors outline-none flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-ink">{n.label}</span>
                  <Badge tone="neutral">{n.id}</Badge>
                </div>
                <dl className="flex flex-col gap-1 text-[12px]">
                  <Row k="Arrives" v={n.arrival} />
                  <Row k="Network fee" v={`${formatRail(n.feeFlatMinor, asset)} ${asset.id}`} />
                  <Row k="Minimum" v={`${formatRail(n.minWithdrawalMinor, asset)} ${asset.id}`} />
                </dl>
              </button>
            ))}
          </div>
        </section>
      )}

      {step >= 2 && asset && network && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
          <div className="bg-surface border border-line rounded-[10px] shadow-e1 p-4 flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="wd-account" className="label">From account</label>
              <select
                id="wd-account"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="h-11 px-3 rounded-[6px] border border-line-2 bg-surface text-[14px] text-ink outline-none focus:border-accent"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nickname} · #{a.number} · {formatAccount(a.freeMarginMinor, a.currency)} available
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="wd-address" className="label">Destination address · {network.label}</label>
              <input
                id="wd-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                spellCheck={false}
                autoComplete="off"
                placeholder={network.id === "TRC20" ? "T…" : network.id.startsWith("BITCOIN") ? "bc1…" : "0x…"}
                aria-invalid={!!addressError}
                aria-describedby={addressError ? "wd-address-error" : undefined}
                className={cn(
                  "w-full h-11 px-3 rounded-[6px] border bg-surface text-[14px] text-ink outline-none",
                  "font-[family-name:var(--font-mono)] placeholder:text-ink-4 transition-colors",
                  addressError ? "border-neg" : "border-line-2 focus:border-accent",
                )}
              />
              {addressError && <p id="wd-address-error" className="text-[12.5px] text-neg">{addressError}</p>}
            </div>

            {step >= 3 && !addressError && address && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="wd-amount" className="label">Amount</label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      id="wd-amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      aria-invalid={quote ? !quote.ok : false}
                      aria-describedby={quote && !quote.ok ? "wd-amount-error" : undefined}
                      className={cn(
                        "w-full h-11 pl-3 pr-14 rounded-[6px] border bg-surface text-[16px] text-ink outline-none",
                        "font-[family-name:var(--font-mono)] tabular-nums placeholder:text-ink-4",
                        quote && !quote.ok ? "border-neg" : "border-line-2 focus:border-accent",
                      )}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-ink-3">{account.currency}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={() => {
                      // Max leaves the fee behind, so "max" never fails validation.
                      const fee = (network.feeFlatMinor * rateMinor(asset.id)) / 10n ** BigInt(asset.decimals);
                      const max = account.freeMarginMinor - fee;
                      setAmount(max > 0n ? (Number(max) / 10 ** account.scale).toFixed(account.scale) : "0");
                    }}
                  >
                    Max
                  </Button>
                </div>
                {quote && !quote.ok && <p id="wd-amount-error" className="text-[12.5px] text-neg">{quote.message}</p>}
              </div>
            )}

            {quote?.ok && (
              <>
                <dl className="flex flex-col gap-1.5 text-[13px] pt-1 border-t border-line">
                  <Row k="You receive" v={`${formatRail(quote.assetNetMinor, asset)} ${asset.id}`} strong className="pt-2.5" />
                  <Row k="Network fee" v={`${formatAccount(quote.feeMinor, account.currency)}`} />
                  <Row k="Debited from account" v={formatAccount(quote.amountMinor + quote.feeMinor, account.currency)} strong />
                  {!isStable(asset.id) && (
                    <Row k="Rate" v={`1 ${asset.id} = ${formatAccount(rateMinor(asset.id), account.currency)}`} />
                  )}
                  <Row k="Estimated arrival" v={`${quote.arrival} after approval`} />
                  <Row k="Confirmations" v={String(quote.confirmations)} />
                </dl>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="wd-code" className="label">Security code</label>
                  <input
                    id="wd-code"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    className="w-full h-11 px-3 rounded-[6px] border border-line-2 bg-surface text-[16px] text-ink outline-none font-[family-name:var(--font-mono)] tracking-[0.3em] placeholder:text-ink-4 placeholder:tracking-normal focus:border-accent"
                  />
                  <p className="text-[12px] text-ink-3">
                    {twoFactorEnrolled ? (
                      <>Enter the current code from your authenticator app.</>
                    ) : (
                      <>
                        A live account would send this to your enrolled second factor. With none set up, this
                        prototype accepts
                        <span className="font-[family-name:var(--font-mono)] text-ink-2"> 000000</span>.{" "}
                        <a href="/app/security" className="text-accent hover:underline underline-offset-4">
                          Set one up
                        </a>{" "}
                        and this step checks it instead.
                      </>
                    )}
                  </p>
                </div>

                {quote.amountMinor >= 1_000_000n && (
                  <div className="flex gap-2.5 rounded-[8px] bg-accent-soft px-3 py-2.5">
                    <Clock className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
                    <p className="text-[12.5px] text-ink-2 leading-relaxed">
                      Payouts of {formatAccount(1_000_000n, account.currency)} or more need approval from two
                      different members of staff, so this one will sit in review a little longer.
                    </p>
                  </div>
                )}

                <div className="flex gap-2.5 rounded-[8px] bg-warn-soft px-3 py-2.5">
                  <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
                  <p className="text-[12.5px] text-ink-2 leading-relaxed">
                    Check the address once more. A crypto payout is irreversible — sent to the wrong address or
                    the wrong network, it cannot be recovered by us or by anyone else.
                  </p>
                </div>

                {error && <p className="text-[13px] text-neg" role="alert">{error}</p>}

                <Button variant="primary" size="lg" disabled={pending || !code.trim()} onClick={submit}>
                  {pending ? "Submitting…" : `Withdraw ${formatAccount(quote.amountMinor, account.currency)}`}
                  <ArrowRight aria-hidden />
                </Button>
              </>
            )}
          </div>

          <aside className="bg-surface border border-line rounded-[10px] shadow-e1 p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-[13.5px] font-semibold text-ink">{asset.id} on {network.label}</h3>
              <Badge tone="demo">Simulated</Badge>
            </div>
            <ol className="flex flex-col gap-2.5 mt-1">
              {[
                ["Submitted", "Debited from your account and queued for review."],
                ["Reviewed", "Staff check the destination and release it."],
                ["On chain", `Arrives ${network.arrival} after ${network.confirmations} confirmations.`],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="grid place-items-center size-5 rounded-full bg-sunken border border-line text-[10px] font-semibold text-ink-3 shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>
                    <span className="block text-[13px] text-ink">{t}</span>
                    <span className="block text-[12px] text-ink-3">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="flex gap-2.5 rounded-[8px] bg-accent-soft px-3 py-2.5 mt-1">
              <Info className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
              <p className="text-[12px] text-ink-2 leading-relaxed">
                Nothing leaves a real wallet. The payout is recorded in this prototype&apos;s own ledger.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

function Row({ k, v, strong, className }: { k: string; v: string; strong?: boolean; className?: string }) {
  return (
    <div className={cn("flex justify-between gap-3", className)}>
      <dt className="text-ink-3">{k}</dt>
      <dd className={cn("font-[family-name:var(--font-mono)] tabular-nums text-right", strong ? "text-ink font-medium" : "text-ink-2")}>
        {v}
      </dd>
    </div>
  );
}

function Submitted({
  result, onAgain,
}: {
  result: { reference: string; needsSecondApproval: boolean };
  onAgain: () => void;
}) {
  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 px-6 py-12 flex flex-col items-center text-center gap-4">
      <span className="grid place-items-center size-12 rounded-[12px] bg-pos-soft text-pos">
        <Check className="size-5" strokeWidth={2.5} aria-hidden />
      </span>
      <div className="max-w-[52ch] flex flex-col gap-1.5">
        <h2 className="text-[17px] font-semibold text-ink">Withdrawal submitted</h2>
        <p className="text-[13.5px] text-ink-2 leading-relaxed">
          Your reference is{" "}
          <span className="font-[family-name:var(--font-mono)] text-ink">{result.reference}</span>. The amount and
          the network fee have been debited and the payout is queued for review.
        </p>
        {result.needsSecondApproval && (
          <p className="text-[13px] text-ink-3 mt-1">
            Because of its size this one needs approval from two different members of staff before it is
            released.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 mt-1">
        <LinkButton href="/app/funding/history" variant="primary" size="md">Track it in history</LinkButton>
        <Button variant="secondary" size="md" onClick={onAgain}>Withdraw again</Button>
      </div>
      <p className="flex items-center gap-1.5 text-[12px] text-ink-3 mt-2">
        <ShieldCheck className="size-3.5" aria-hidden />
        Confirmed with your security code and recorded in your security activity.
      </p>
    </div>
  );
}
