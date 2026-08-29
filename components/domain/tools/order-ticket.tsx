"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { TrendingUp, TrendingDown, Check, AlertCircle } from "lucide-react";
import { submitOrder, type OrderResult } from "@/lib/trading/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * The order ticket.
 *
 * Everything crosses the boundary as a string: instrument specs, prices and
 * volumes are all integers too wide or too precise to survive a float, and the
 * margin shown here is computed with the same arithmetic the server re-runs
 * before it will accept the order. This estimate is never authoritative — the
 * server checks margin again, inside the transaction, against a balance that
 * may have moved.
 */

export type TicketInstrument = {
  symbol: string;
  priceScale: number;
  volumeScale: number;
  contractSize: string;
  minVolumeMinor: string;
  maxVolumeMinor: string;
  stepVolumeMinor: string;
  quoteCurrency: string;
  /** Current ask and bid, in the instrument's own scale. */
  askMinor: string;
  bidMinor: string;
};

export type TicketAccount = {
  id: string;
  number: string;
  nickname: string | null;
  kind: string;
  currency: string;
  scale: number;
  leverage: number;
  freeMarginMinor: string;
};

const pow10 = (n: number) => 10n ** BigInt(n);

/** Lots typed by a human -> minor units, without a float in the middle. */
function parseVolume(text: string, scale: number): bigint | null {
  const t = text.trim();
  if (!/^\d*\.?\d*$/.test(t) || t === "" || t === ".") return null;
  const [whole, frac = ""] = t.split(".");
  if (frac.length > scale) return null;
  return BigInt(whole || "0") * pow10(scale) + BigInt((frac || "0").padEnd(scale, "0") || "0");
}

function parsePrice(text: string, scale: number): bigint | null {
  return parseVolume(text, scale);
}

function fmt(minor: bigint, scale: number): string {
  const neg = minor < 0n;
  const a = neg ? -minor : minor;
  const d = pow10(scale);
  const whole = (a / d).toLocaleString("en-US");
  return `${neg ? "−" : ""}${whole}${scale > 0 ? `.${(a % d).toString().padStart(scale, "0")}` : ""}`;
}

export function OrderTicket({
  instruments, accounts,
}: {
  instruments: TicketInstrument[];
  accounts: TicketAccount[];
}) {
  const router = useRouter();
  const [accountId, setAccountId] = React.useState(accounts[0]?.id ?? "");
  const [symbol, setSymbol] = React.useState(instruments[0]?.symbol ?? "");
  const [type, setType] = React.useState<"MARKET" | "LIMIT" | "STOP">("MARKET");
  // Which side the estimate prices. A buy crosses to the ask, a sell to the bid,
  // exactly as the server fills them — showing the ask for both understated a
  // sell's contract value by the spread, and bidMinor was shipped and unread.
  const [side, setSide] = React.useState<"BUY" | "SELL">("BUY");
  const [volume, setVolume] = React.useState("0.10");
  const [price, setPrice] = React.useState("");
  const [sl, setSl] = React.useState("");
  const [tp, setTp] = React.useState("");
  const [result, setResult] = React.useState<OrderResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const account = accounts.find((a) => a.id === accountId);
  const inst = instruments.find((i) => i.symbol === symbol);

  const volumeMinor = inst ? parseVolume(volume, inst.volumeScale) : null;
  const priceMinor = inst && price ? parsePrice(price, inst.priceScale) : null;

  // Same formula as lib/trading/margin.ts, on the numbers the user can see.
  const estimate = React.useMemo(() => {
    if (!inst || !account || volumeMinor === null || volumeMinor <= 0n) return null;
    const entry = type === "MARKET" ? BigInt(side === "BUY" ? inst.askMinor : inst.bidMinor) : priceMinor;
    if (entry === null || entry <= 0n) return null;
    const numerator = volumeMinor * BigInt(inst.contractSize) * entry * pow10(account.scale);
    const denominator = pow10(inst.volumeScale) * pow10(inst.priceScale) * BigInt(account.leverage);
    const margin = (numerator + denominator - 1n) / denominator;
    return { margin, notional: numerator / (pow10(inst.volumeScale) * pow10(inst.priceScale)) };
  }, [inst, account, volumeMinor, priceMinor, type, side]);

  const free = account ? BigInt(account.freeMarginMinor) : 0n;
  const shortBy = estimate && estimate.margin > free ? estimate.margin - free : null;

  const sizeProblem = (() => {
    if (!inst) return null;
    if (volumeMinor === null) return `Volume takes up to ${inst.volumeScale} decimal places.`;
    if (volumeMinor <= 0n) return "Enter a volume greater than zero.";
    if (volumeMinor < BigInt(inst.minVolumeMinor)) return `Minimum is ${fmt(BigInt(inst.minVolumeMinor), inst.volumeScale)} lots.`;
    if (volumeMinor > BigInt(inst.maxVolumeMinor)) return `Maximum is ${fmt(BigInt(inst.maxVolumeMinor), inst.volumeScale)} lots.`;
    if (volumeMinor % BigInt(inst.stepVolumeMinor) !== 0n) return `Must be a multiple of ${fmt(BigInt(inst.stepVolumeMinor), inst.volumeScale)}.`;
    if (type !== "MARKET" && (priceMinor === null || priceMinor <= 0n)) return "Enter a price for a pending order.";
    return null;
  })();

  const blocked = !account || !inst || sizeProblem !== null || pending;

  const place = (side: "BUY" | "SELL") =>
    startTransition(async () => {
      setResult(null);
      const r = await submitOrder({
        accountId, symbol, side, type,
        volumeMinor: String(volumeMinor),
        limitPriceMinor: type === "MARKET" ? null : String(priceMinor),
        stopLossMinor: sl && inst ? String(parsePrice(sl, inst.priceScale)) : null,
        takeProfitMinor: tp && inst ? String(parsePrice(tp, inst.priceScale)) : null,
      });
      setResult(r);
      if (r.ok) { setSl(""); setTp(""); router.refresh(); }
    });

  if (!accounts.length) {
    return <p className="p-3 text-[12.5px] text-ink-3">Open a trading account to place orders.</p>;
  }

  const field = "h-8 w-full px-2 rounded-[5px] border border-line bg-surface text-[12.5px] text-ink " +
    "font-[family-name:var(--font-mono)] tabular-nums outline-none focus:border-accent";

  return (
    <div className="p-3 flex flex-col gap-2.5">
      <label className="flex flex-col gap-1">
        <span className="label !text-[9.5px]">Account</span>
        <select value={accountId} onChange={(e) => setAccountId(e.currentTarget.value)} className={field}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              #{a.number} {a.nickname ?? ""} · {a.kind.toLowerCase()} · 1:{a.leverage}
            </option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">Symbol</span>
          <select value={symbol} onChange={(e) => setSymbol(e.currentTarget.value)} className={field}>
            {instruments.map((i) => <option key={i.symbol} value={i.symbol}>{i.symbol}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">Type</span>
          <select value={type} onChange={(e) => setType(e.currentTarget.value as never)} className={field}>
            <option value="MARKET">Market</option>
            <option value="LIMIT">Limit</option>
            <option value="STOP">Stop</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">Volume (lots)</span>
          <input value={volume} onChange={(e) => setVolume(e.currentTarget.value)} inputMode="decimal" className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">
            {type === "MARKET" ? (side === "BUY" ? "Ask" : "Bid") : "Price"}
          </span>
          {type === "MARKET" ? (
            <output className={cn(field, "grid items-center text-ink-2")}>
              {inst ? fmt(BigInt(side === "BUY" ? inst.askMinor : inst.bidMinor), inst.priceScale) : "—"}
            </output>
          ) : (
            <input value={price} onChange={(e) => setPrice(e.currentTarget.value)} inputMode="decimal" placeholder={inst ? fmt(BigInt(inst.askMinor), inst.priceScale) : ""} className={field} />
          )}
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">Stop loss</span>
          <input value={sl} onChange={(e) => setSl(e.currentTarget.value)} inputMode="decimal" placeholder="optional" className={field} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label !text-[9.5px]">Take profit</span>
          <input value={tp} onChange={(e) => setTp(e.currentTarget.value)} inputMode="decimal" placeholder="optional" className={field} />
        </label>
      </div>

      <div className="flex flex-col gap-1 pt-2 border-t border-line text-[12.5px]">
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Contract value</span>
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
            {estimate && account ? `${fmt(estimate.notional, account.scale)} ${account.currency}` : "—"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Margin required</span>
          <span className={cn(
            "font-[family-name:var(--font-mono)] tabular-nums",
            shortBy ? "text-neg" : "text-ink",
          )}>
            {estimate && account ? `${fmt(estimate.margin, account.scale)} ${account.currency}` : "—"}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-ink-3">Free margin</span>
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
            {account ? `${fmt(free, account.scale)} ${account.currency}` : "—"}
          </span>
        </div>
      </div>

      {sizeProblem && <p className="text-[11.5px] text-warn">{sizeProblem}</p>}
      {shortBy && account && !sizeProblem && (
        <p className="text-[11.5px] text-neg">
          {fmt(shortBy, account.scale)} {account.currency} short of the margin this needs.
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="primary" size="md" className="!bg-pos" disabled={blocked}
          onFocus={() => setSide("BUY")} onMouseEnter={() => setSide("BUY")}
          onClick={() => place("BUY")}
        >
          <TrendingUp aria-hidden /> {pending ? "…" : "Buy"}
        </Button>
        <Button
          variant="primary" size="md" className="!bg-neg" disabled={blocked}
          onFocus={() => setSide("SELL")} onMouseEnter={() => setSide("SELL")}
          onClick={() => place("SELL")}
        >
          <TrendingDown aria-hidden /> {pending ? "…" : "Sell"}
        </Button>
      </div>

      {result && (
        <p className={cn(
          "flex items-start gap-1.5 text-[12px] rounded-[6px] px-2 py-1.5",
          result.ok ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg",
        )}>
          {result.ok
            ? <Check className="size-3.5 shrink-0 mt-0.5" aria-hidden />
            : <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden />}
          <span>{result.ok ? result.message : result.error}</span>
        </p>
      )}

      <p className="text-[11px] text-ink-3 leading-snug">
        <Badge tone="demo" className="mr-1.5">Simulated</Badge>
        Orders fill against the mock broker at the current quote and move real rows in this
        database. Nothing reaches a venue. Pending orders are recorded but not triggered —
        nothing here watches the tape.
      </p>
    </div>
  );
}
