"use client";

import * as React from "react";
import QRCode from "qrcode";
import { ArrowLeft, Check, Copy, Info, TriangleAlert, Wallet } from "lucide-react";
import { ASSETS, demoAddress, formatRail, type Asset, type Network } from "@/lib/demo/funding";

import { AssetCard } from "./asset-card";
import { StepRail } from "./step-rail";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const STEPS = ["Asset", "Network", "Account", "Address"];

export type FundableAccount = {
  id: string;
  number: string;
  nickname: string;
  kind: string;
  currency: string;
  balanceMinor: bigint;
  scale: number;
};

export function DepositFlow({ accounts }: { accounts: FundableAccount[] }) {

  const [asset, setAsset] = React.useState<Asset | null>(null);
  const [network, setNetwork] = React.useState<Network | null>(null);
  const [accountId, setAccountId] = React.useState<string | null>(null);
  const step = !asset ? 0 : !network ? 1 : !accountId ? 2 : 3;

  if (!accounts.length) {
    return (
      <div className="bg-surface border border-line rounded-card shadow-e1">
        <EmptyState
          icon={Wallet}
          title="Open a live account first"
          description="Deposits are paid into a specific trading account, so you'll need one before you can fund it."
          action={<LinkButton href="/app/accounts/new" variant="primary" size="lg">Open a live account</LinkButton>}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <StepRail steps={STEPS} current={step} />
        {step > 0 && (
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              if (accountId) setAccountId(null);
              else if (network) setNetwork(null);
              else setAsset(null);
            }}
          >
            <ArrowLeft aria-hidden /> Back
          </Button>
        )}
      </div>

      {step === 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Choose an asset</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {ASSETS.map((a) => (
              <AssetCard key={a.id} asset={a} mode="deposit" onSelect={() => setAsset(a)} />
            ))}
          </div>
        </section>
      )}

      {step === 1 && asset && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Choose a network for {asset.id}</h2>
          <p className="text-[13px] text-ink-3 -mt-1.5">
            The network must match the one you send from. Sending on the wrong network loses the funds permanently.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {asset.networks.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => setNetwork(n)}
                className="text-left rounded-card border border-line bg-surface p-3.5 shadow-e1
                           hover:border-line-2 transition-colors outline-none flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13.5px] font-semibold text-ink">{n.label}</span>
                  <Badge tone="neutral">{n.id}</Badge>
                </div>
                <dl className="flex flex-col gap-1 text-[12px]">
                  <div className="flex justify-between"><dt className="text-ink-3">Arrives</dt><dd className="text-ink-2">{n.arrival}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-3">Confirmations</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{n.confirmations}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-3">Network fee</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{formatRail(n.feeFlatMinor, asset)} {asset.id}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-3">Minimum</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{formatRail(n.minDepositMinor, asset)} {asset.id}</dd></div>
                </dl>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 2 && asset && network && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[15px] font-semibold text-ink">Credit which account?</h2>
          <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => setAccountId(a.id)}
                className="text-left rounded-card border border-line bg-surface p-3.5 shadow-e1
                           hover:border-line-2 transition-colors outline-none"
              >
                <span className="block text-[13.5px] font-semibold text-ink">{a.nickname}</span>
                <span className="block text-[11.5px] font-[family-name:var(--font-mono)] text-ink-3 mt-0.5">
                  #{a.number} · {a.kind}
                </span>
                <span className="block text-[12.5px] text-ink-2 mt-2">
                  Balance{" "}
                  <span className="font-[family-name:var(--font-mono)] tabular-nums">
                    {(Number(a.balanceMinor) / 10 ** a.scale).toLocaleString("en-US", { minimumFractionDigits: 2 })} {a.currency}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {step === 3 && asset && network && accountId && (
        <DepositAddress
          asset={asset}
          network={network}
          account={accounts.find((a) => a.id === accountId)!}
          onRestart={() => { setAsset(null); setNetwork(null); setAccountId(null); }}
        />
      )}
    </div>
  );
}

function DepositAddress({
  asset, network, account, onRestart,
}: {
  asset: Asset;
  network: Network;
  account: { nickname: string; number: string };
  onRestart: () => void;
}) {
  const address = demoAddress(asset.id, network.id);
  const [qr, setQr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    QRCode.toString(address, { type: "svg", margin: 0, errorCorrectionLevel: "M" })
      .then(setQr)
      .catch(() => setQr(null));
  }, [address]);

  const copy = async () => {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
      <div className="bg-surface border border-line rounded-card shadow-e1 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">Your {asset.id} deposit address</h2>
            <p className="text-[12.5px] text-ink-3 mt-0.5">{network.label} · credits {account.nickname} (#{account.number})</p>
          </div>
          <Badge tone="warning">Deposits not enabled</Badge>
        </div>

        <div className="p-4 flex flex-col sm:flex-row gap-5">
          <div className="shrink-0 mx-auto sm:mx-0">
            <div
              className="size-[150px] rounded-control border border-line bg-white p-2.5 [&_svg]:size-full [&_path]:fill-[#0C1017]"
              dangerouslySetInnerHTML={qr ? { __html: qr } : undefined}
              role="img"
              aria-label={`QR code for the ${asset.id} deposit address`}
            />
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-3">
            <div>
              <p className="label mb-1.5">Address</p>
              <div className="flex items-stretch gap-1.5">
                <code className="flex-1 min-w-0 break-all rounded-control border border-line bg-sunken px-2.5 py-2
                                 text-[12px] font-[family-name:var(--font-mono)] text-ink leading-relaxed">
                  {address}
                </code>
                <Button variant="secondary" size="md" onClick={copy} aria-label="Copy address" className="shrink-0 self-start">
                  {copied ? <Check className="text-pos" aria-hidden /> : <Copy aria-hidden />}
                </Button>
              </div>
              {copied && <p className="text-[12px] text-pos mt-1.5">Address copied</p>}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12.5px]">
              <div className="flex justify-between"><dt className="text-ink-3">Network</dt><dd className="text-ink-2">{network.id}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">Arrives</dt><dd className="text-ink-2">{network.arrival}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">Minimum</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{formatRail(network.minDepositMinor, asset)} {asset.id}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-3">Confirmations</dt><dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{network.confirmations}</dd></div>
            </dl>
          </div>
        </div>

        <div className="px-4 pb-4">
          <div className="flex gap-2.5 rounded-control bg-warn-soft px-3 py-2.5">
            <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
            <p className="text-[12.5px] text-ink-2 leading-relaxed">
              Send only <strong className="text-ink">{asset.id}</strong> on <strong className="text-ink">{network.label}</strong>.
              Anything else sent to this address cannot be recovered.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 py-3 border-t border-line bg-sunken/60">
          <Button variant="secondary" size="md" onClick={onRestart}>Start another deposit</Button>
          <LinkButton href="/app/funding/history" variant="quiet" size="md">View deposit history</LinkButton>
        </div>
      </div>

      <aside className="bg-surface border border-line rounded-card shadow-e1 p-4 flex flex-col gap-3">
        <h3 className="text-[13.5px] font-semibold text-ink">What happens next</h3>
        <ol className="flex flex-col gap-3">
          {[
            ["Send from your wallet", `Use the address above on ${network.label}.`],
            ["We detect the transaction", `After ${network.confirmations} confirmations, usually ${network.arrival}.`],
            ["Funds credited", `${account.nickname} is credited and you get a notification.`],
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
        <div className="flex gap-2.5 rounded-control bg-warn-soft px-3 py-2.5 mt-1">
          <Info className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
          <p className="text-[12px] text-ink-2 leading-relaxed">
            <strong className="text-ink">Do not send funds to this address.</strong> Deposits are not enabled: the
            address is not monitored and anything sent to it cannot be recovered.
          </p>
        </div>
      </aside>
    </section>
  );
}
