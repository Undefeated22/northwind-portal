"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Check, AlertCircle } from "lucide-react";
import { addHouseStudy, removeAnyStudy, type StudyAdminResult } from "@/lib/admin/chart-studies";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

export type AdminStudyRow = {
  id: string;
  symbol: string;
  kind: "SMA" | "EMA" | "LEVEL";
  period: number | null;
  priceText: string | null;
  colorSlot: number;
  label: string | null;
  /** Null for a house default. */
  owner: string | null;
  placedBy: string | null;
};

function useStudyAction() {
  const router = useRouter();
  const [result, setResult] = React.useState<StudyAdminResult | null>(null);
  const [pending, start] = React.useTransition();
  const run = (fn: () => Promise<StudyAdminResult>) =>
    start(async () => {
      setResult(null);
      const r = await fn();
      setResult(r);
      if (r.ok) router.refresh();
    });
  return { result, pending, run };
}

function Msg({ result }: { result: StudyAdminResult | null }) {
  if (!result) return null;
  return (
    <span className={cn("inline-flex items-center gap-1 text-[12px]", result.ok ? "text-pos" : "text-neg")}>
      {result.ok ? <Check className="size-3.5" aria-hidden /> : <AlertCircle className="size-3.5" aria-hidden />}
      {result.ok ? result.message : result.error}
    </span>
  );
}

/** One overlay, house or client, with the control to clear it. */
export function StudyRow({ study, canWrite }: { study: AdminStudyRow; canWrite: boolean }) {
  const { result, pending, run } = useStudyAction();
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12.5px]">
      <span className="size-2.5 rounded-[3px] shrink-0" style={{ background: `var(--cat-${study.colorSlot})` }} aria-hidden />
      <span className="font-[family-name:var(--font-mono)] text-ink w-[70px]">{study.symbol}</span>
      <span className="font-[family-name:var(--font-mono)] text-ink-2 w-[110px]">
        {study.kind === "LEVEL" ? study.priceText : `${study.kind} ${study.period}`}
      </span>
      <Badge tone={study.owner ? "neutral" : "accent"}>{study.owner ? "client" : "house"}</Badge>
      <span className="text-ink-3 flex-1 min-w-[160px]">
        {study.owner ?? `placed by ${study.placedBy ?? "staff"}`}
        {study.label && ` · ${study.label}`}
      </span>
      {canWrite && (
        <Button variant="quiet" size="sm" disabled={pending} onClick={() => run(() => removeAnyStudy(study.id))}>
          <X aria-hidden /> {pending ? "Removing…" : "Remove"}
        </Button>
      )}
      <Msg result={result} />
    </li>
  );
}

/** Place an overlay on every client's chart for one instrument. */
export function HouseStudyForm({ symbols }: { symbols: string[] }) {
  const { result, pending, run } = useStudyAction();
  const [symbol, setSymbol] = React.useState(symbols[0] ?? "");
  const [kind, setKind] = React.useState<"SMA" | "EMA" | "LEVEL">("SMA");
  const [period, setPeriod] = React.useState("50");
  const [price, setPrice] = React.useState("");
  const [label, setLabel] = React.useState("");

  const field = "h-8 px-2 rounded-[5px] border border-line bg-surface text-[12.5px] text-ink outline-none focus:border-accent";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-0.5">
          <span className="label !text-[9px]">Instrument</span>
          <select value={symbol} onChange={(e) => setSymbol(e.currentTarget.value)} className={field}>
            {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-0.5">
          <span className="label !text-[9px]">Type</span>
          <select value={kind} onChange={(e) => setKind(e.currentTarget.value as never)} className={field}>
            <option value="SMA">Moving average</option>
            <option value="EMA">Exponential MA</option>
            <option value="LEVEL">Price level</option>
          </select>
        </label>
        {kind === "LEVEL" ? (
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Price</span>
            <input value={price} onChange={(e) => setPrice(e.currentTarget.value)} inputMode="decimal"
                   className={cn(field, "w-[110px] font-[family-name:var(--font-mono)]")} />
          </label>
        ) : (
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Bars</span>
            <input value={period} onChange={(e) => setPeriod(e.currentTarget.value)} inputMode="numeric"
                   className={cn(field, "w-[70px] font-[family-name:var(--font-mono)]")} />
          </label>
        )}
        <label className="flex flex-col gap-0.5">
          <span className="label !text-[9px]">Note</span>
          <input value={label} onChange={(e) => setLabel(e.currentTarget.value)} placeholder="optional"
                 maxLength={40} className={cn(field, "w-[150px]")} />
        </label>
        <Button
          variant="primary" size="md" disabled={pending || !symbol}
          onClick={() => run(() => addHouseStudy({
            symbol, kind,
            period: kind === "LEVEL" ? undefined : period,
            price: kind === "LEVEL" ? price : undefined,
            colorSlot: 1,
            label: label || undefined,
          }))}
        >
          <Plus aria-hidden /> {pending ? "Adding…" : "Add to every chart"}
        </Button>
      </div>
      <Msg result={result} />
    </div>
  );
}
