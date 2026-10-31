"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, AlertCircle, TriangleAlert } from "lucide-react";
import { updateFeedSettings, type FeedResult } from "@/lib/admin/feed-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

export type FeedForm = {
  bars: number;
  timeframe: string;
  refreshMs: number;
  streaming: boolean;
  driftBps: number;
  volatilityBps: number;
};

const TIMEFRAMES = ["M5", "M15", "H1", "H4", "D1"];

export function FeedControls({ initial, canWrite }: { initial: FeedForm; canWrite: boolean }) {
  const router = useRouter();
  const [form, setForm] = React.useState(initial);
  const [result, setResult] = React.useState<FeedResult | null>(null);
  const [pending, start] = React.useTransition();

  const set = <K extends keyof FeedForm>(k: K, v: FeedForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = () =>
    start(async () => {
      setResult(null);
      const r = await updateFeedSettings(form);
      setResult(r);
      if (r.ok) router.refresh();
    });

  const field = "h-8 px-2 rounded-[5px] border border-line bg-surface text-[12.5px] text-ink outline-none focus:border-accent disabled:opacity-50";
  const shaped = form.driftBps !== 0 || form.volatilityBps !== initial.volatilityBps;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="label mb-1.5">What clients see</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Bars shown</span>
            <input type="number" min={20} max={500} value={form.bars} disabled={!canWrite}
                   onChange={(e) => set("bars", Number(e.currentTarget.value))}
                   className={cn(field, "w-[86px] font-[family-name:var(--font-mono)]")} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Timeframe</span>
            <select value={form.timeframe} disabled={!canWrite}
                    onChange={(e) => set("timeframe", e.currentTarget.value)} className={field}>
              {TIMEFRAMES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Refresh</span>
            <select value={form.refreshMs} disabled={!canWrite}
                    onChange={(e) => set("refreshMs", Number(e.currentTarget.value))} className={field}>
              {[1000, 2000, 5000, 15_000, 60_000].map((ms) => (
                <option key={ms} value={ms}>{ms < 60_000 ? `${ms / 1000}s` : "1m"}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5 h-8 text-[12.5px] text-ink-2">
            <input type="checkbox" checked={form.streaming} disabled={!canWrite}
                   onChange={(e) => set("streaming", e.currentTarget.checked)} />
            Stream continuously
          </label>
        </div>
        {!form.streaming && (
          <p className="text-[12px] text-ink-3 mt-1.5">
            Off means every chart shows a static snapshot. Nothing is hidden from the client — the
            price simply stops updating, and the chart says so rather than looking current.
          </p>
        )}
      </div>

      {/* Separated deliberately: these do not describe a display, they change
          the prices themselves. */}
      <div className="rounded-control border border-warn/40 bg-warn-soft p-3">
        <p className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
          <TriangleAlert className="size-4 text-warn" aria-hidden />
          Simulated price shaping
          <Badge tone="demo">Demo feed only</Badge>
        </p>
        <p className="text-[12px] text-ink-2 mt-1 leading-relaxed">
          These steer the generated price so a demonstration can show a rising or a choppy market.
          They affect the simulated feed and nothing else. When a licensed feed is connected this
          block must be <strong>removed</strong>, not left switched to zero: prices an operator can
          move while clients trade against them are market manipulation, whatever the intent. Every
          change here is written to the audit log as its own event.
        </p>
        <div className="flex flex-wrap items-end gap-2 mt-2.5">
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Drift (bps/step)</span>
            <input type="number" min={-50} max={50} value={form.driftBps} disabled={!canWrite}
                   onChange={(e) => set("driftBps", Number(e.currentTarget.value))}
                   className={cn(field, "w-[86px] font-[family-name:var(--font-mono)]")} />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="label !text-[9px]">Movement (bps)</span>
            <input type="number" min={0} max={200} value={form.volatilityBps} disabled={!canWrite}
                   onChange={(e) => set("volatilityBps", Number(e.currentTarget.value))}
                   className={cn(field, "w-[96px] font-[family-name:var(--font-mono)]")} />
          </label>
          <span className="text-[11.5px] text-ink-3 h-8 flex items-center">
            {form.driftBps > 0 ? "trending up" : form.driftBps < 0 ? "trending down" : "no trend"}
            {form.volatilityBps === 0 ? " · flat" : form.volatilityBps > 60 ? " · choppy" : " · normal"}
          </span>
        </div>
      </div>

      {canWrite && (
        <div className="flex items-center gap-2">
          <Button variant="primary" size="md" disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save feed settings"}
          </Button>
          {shaped && <span className="text-[12px] text-warn">Price shaping is active</span>}
          {result && (
            <span className={cn("inline-flex items-center gap-1 text-[12px]", result.ok ? "text-pos" : "text-neg")}>
              {result.ok ? <Check className="size-3.5" aria-hidden /> : <AlertCircle className="size-3.5" aria-hidden />}
              {result.ok ? result.message : result.error}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
