"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Check, AlertCircle } from "lucide-react";
import { addStudy, removeStudy, type StudyResult } from "@/lib/trading/study-actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export type StudyView = {
  id: string;
  kind: "SMA" | "EMA" | "LEVEL";
  period: number | null;
  priceText: string | null;
  colorSlot: number;
  label: string | null;
  /** Placed by the back office, on every client's chart. Not the client's to remove. */
  house: boolean;
};

/**
 * Adding and removing chart overlays.
 *
 * Deliberately a form rather than click-on-the-chart drawing: a price typed to
 * the instrument's own scale is exact, where a pixel converted back to a price
 * is off by whatever the chart's vertical resolution happens to be. A level that
 * is one tick from where the client meant it is worse than no level.
 */
export function ChartStudies({
  symbol, priceScale, studies,
}: {
  symbol: string;
  priceScale: number;
  studies: StudyView[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [kind, setKind] = React.useState<"SMA" | "EMA" | "LEVEL">("SMA");
  const [period, setPeriod] = React.useState("20");
  const [price, setPrice] = React.useState("");
  const [label, setLabel] = React.useState("");
  const [result, setResult] = React.useState<StudyResult | null>(null);
  const [pending, start] = React.useTransition();

  const submit = () =>
    start(async () => {
      setResult(null);
      const r = await addStudy({
        symbol, kind,
        period: kind === "LEVEL" ? undefined : period,
        price: kind === "LEVEL" ? price : undefined,
        colorSlot: (studies.filter((s) => !s.house).length % 5) + 1,
        label: label || undefined,
      });
      setResult(r);
      if (r.ok) { setOpen(false); setPrice(""); setLabel(""); router.refresh(); }
    });

  const drop = (id: string) =>
    start(async () => {
      const r = await removeStudy(id);
      setResult(r);
      if (r.ok) router.refresh();
    });

  const field = "h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12px] text-ink outline-none focus:border-accent";

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {studies.map((s) => (
          <span
            key={s.id}
            className="inline-flex items-center gap-1.5 rounded-[5px] border border-line bg-sunken pl-2 pr-1 py-0.5 text-[11.5px]"
          >
            <span className="size-2 rounded-[2px] shrink-0" style={{ background: `var(--cat-${s.colorSlot})` }} aria-hidden />
            <span className="font-[family-name:var(--font-mono)] text-ink-2">
              {s.kind === "LEVEL" ? s.priceText : `${s.kind} ${s.period}`}
            </span>
            {s.label && <span className="text-ink-3">· {s.label}</span>}
            {s.house ? (
              // No remove control, because the server refuses it. A button that
              // is always rejected is worse than no button.
              <span className="text-[10px] uppercase tracking-[0.06em] text-ink-4 pr-1" title="Placed by Northwind on every client's chart">
                house
              </span>
            ) : (
              <button
                type="button" onClick={() => drop(s.id)} disabled={pending}
                aria-label={`Remove ${s.kind === "LEVEL" ? `level at ${s.priceText}` : `${s.kind} ${s.period}`}`}
                className="grid place-items-center size-4 rounded text-ink-4 hover:text-neg hover:bg-neg-soft disabled:opacity-40"
              >
                <X className="size-3" aria-hidden />
              </button>
            )}
          </span>
        ))}
        <Button variant="quiet" size="sm" onClick={() => setOpen((v) => !v)} disabled={pending}>
          <Plus aria-hidden /> Overlay
        </Button>
      </div>

      {open && (
        <div className="flex flex-wrap items-end gap-1.5 rounded-control border border-line bg-surface p-2">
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
              <input
                value={price} onChange={(e) => setPrice(e.currentTarget.value)}
                inputMode="decimal" placeholder={`${priceScale} dp`}
                className={cn(field, "w-[100px] font-[family-name:var(--font-mono)]")}
              />
            </label>
          ) : (
            <label className="flex flex-col gap-0.5">
              <span className="label !text-[9px]">Bars</span>
              <input
                value={period} onChange={(e) => setPeriod(e.currentTarget.value)}
                inputMode="numeric" className={cn(field, "w-[64px] font-[family-name:var(--font-mono)]")}
              />
            </label>
          )}

          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Note</span>
            <input
              value={label} onChange={(e) => setLabel(e.currentTarget.value)}
              placeholder="optional" maxLength={40} className={cn(field, "w-[130px]")}
            />
          </label>

          <Button variant="primary" size="sm" onClick={submit} disabled={pending}>
            {pending ? "Adding…" : "Add"}
          </Button>
        </div>
      )}

      {result && (
        <p className={cn("flex items-center gap-1 text-[11.5px]", result.ok ? "text-pos" : "text-neg")}>
          {result.ok ? <Check className="size-3" aria-hidden /> : <AlertCircle className="size-3" aria-hidden />}
          {result.ok ? result.message : result.error}
        </p>
      )}
    </div>
  );
}
