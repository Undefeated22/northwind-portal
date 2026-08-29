"use client";

import * as React from "react";
import { CandlestickChart, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

export type Bar = { t: number; o: string; h: string; l: string; c: string };
export type Overlay = {
  id: string;
  kind: "SMA" | "EMA" | "LEVEL";
  period: number | null;
  priceMinor: string | null;
  colorSlot: number;
  house: boolean;
};

const TIMEFRAMES = ["M5", "M15", "H1", "H4", "D1"] as const;

/**
 * The price chart, live.
 *
 * Two things move it: the client changing symbol or timeframe, which refetches,
 * and the quote stream, which updates the FORMING candle — the last one — the
 * way a real chart does. Earlier candles are settled history and are never
 * rewritten by a tick, because a bar that changes after it closed is a chart
 * that disagrees with the order history under it.
 *
 * All overlay maths is done here from integer strings. No BigInt crosses the
 * boundary and no function does either — the render-prop version of this
 * component threw at runtime for exactly that reason.
 */
export function LiveChart({
  symbols, initialSymbol, initialTimeframe, initialBars, initialDigits, overlays, streaming,
}: {
  symbols: string[];
  initialSymbol: string;
  initialTimeframe: string;
  initialBars: Bar[];
  initialDigits: number;
  overlays: Overlay[];
  streaming: boolean;
}) {
  const [symbol, setSymbol] = React.useState(initialSymbol);
  const [timeframe, setTimeframe] = React.useState(initialTimeframe);
  const [bars, setBars] = React.useState<Bar[]>(initialBars);
  const [digits, setDigits] = React.useState(initialDigits);
  const [error, setError] = React.useState<string | null>(null);
  // isPending rather than a loading flag: setting state synchronously in an
  // effect body triggers cascading renders, and this repo's lint refuses it.
  const [loading, startFetch] = React.useTransition();

  // Refetch when the client changes what they are looking at.
  React.useEffect(() => {
    if (symbol === initialSymbol && timeframe === initialTimeframe) return;
    let cancelled = false;
    startFetch(async () => {
      try {
        const r = await fetch(`/api/candles?symbol=${encodeURIComponent(symbol)}&timeframe=${timeframe}`);
        const body = await r.json();
        if (cancelled) return;
        if (!r.ok) { setError(body.error ?? "Could not load that chart."); return; }
        setError(null);
        setBars(body.bars);
        setDigits(body.digits);
      } catch {
        if (!cancelled) setError("Could not load that chart.");
      }
    });
    return () => { cancelled = true; };
  }, [symbol, timeframe, initialSymbol, initialTimeframe]);

  // The forming candle follows the stream.
  React.useEffect(() => {
    if (!streaming) return;
    const source = new EventSource("/api/stream/quotes");
    const onTicks = (e: MessageEvent) => {
      try {
        const ticks = JSON.parse(e.data) as { symbol: string; bidMinor: string }[];
        const tick = ticks.find((t) => t.symbol === symbol);
        if (!tick) return;
        setBars((prev) => {
          if (!prev.length) return prev;
          const last = prev[prev.length - 1];
          const price = BigInt(tick.bidMinor);
          // Only the last bar moves. High and low widen; they never narrow,
          // because a candle's wick records what happened, not what is happening.
          const next: Bar = {
            t: last.t,
            o: last.o,
            h: (price > BigInt(last.h) ? price : BigInt(last.h)).toString(),
            l: (price < BigInt(last.l) ? price : BigInt(last.l)).toString(),
            c: price.toString(),
          };
          return [...prev.slice(0, -1), next];
        });
      } catch { /* a malformed frame is skipped, not rendered */ }
    };
    source.addEventListener("ticks", onTicks as EventListener);
    return () => {
      source.removeEventListener("ticks", onTicks as EventListener);
      source.close();
    };
  }, [symbol, streaming]);

  const last = bars[bars.length - 1];
  const fmt = (minor: string) => {
    const d = 10n ** BigInt(digits);
    const v = BigInt(minor);
    return `${v / d}.${(v % d).toString().padStart(digits, "0")}`;
  };

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2.5 pb-1">
        <label className="sr-only" htmlFor="chart-symbol">Instrument</label>
        <select
          id="chart-symbol" value={symbol} onChange={(e) => setSymbol(e.currentTarget.value)}
          className="h-7 px-1.5 rounded-[5px] border border-line bg-surface text-[12.5px] font-medium text-ink outline-none focus:border-accent"
        >
          {symbols.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>

        <div className="flex rounded-[5px] border border-line overflow-hidden" role="group" aria-label="Timeframe">
          {TIMEFRAMES.map((t) => (
            <button
              key={t} type="button" onClick={() => setTimeframe(t)}
              aria-pressed={timeframe === t}
              className={cn(
                "px-2 h-7 text-[11.5px] font-[family-name:var(--font-mono)] transition-colors",
                timeframe === t ? "bg-accent text-accent-fg" : "text-ink-3 hover:bg-sunken hover:text-ink",
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {last && (
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-[13px] text-ink ml-auto">
            {fmt(last.c)}
          </span>
        )}
        {loading && <span className="text-[11.5px] text-ink-3">loading…</span>}
        {streaming && !loading && <Badge tone="positive">Live</Badge>}
      </div>

      {error ? (
        <div className="flex items-start gap-2 px-4 py-8">
          <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
          <p className="text-[13px] text-ink-2">{error}</p>
        </div>
      ) : (
        <div className="p-3 pt-1">
          <Candles bars={bars} digits={digits} overlays={overlays} />
          <p className="text-[11px] text-ink-3 mt-1.5">
            {bars.length} bars · {timeframe}
            {streaming && " · the last candle follows the live price"}
          </p>
        </div>
      )}
    </div>
  );
}

/** Simple moving average over integer closes. Nulls until the window fills. */
function sma(closes: bigint[], period: number): (bigint | null)[] {
  const out: (bigint | null)[] = [];
  let win = 0n;
  for (let i = 0; i < closes.length; i++) {
    win += closes[i];
    if (i >= period) win -= closes[i - period];
    out.push(i >= period - 1 ? win / BigInt(period) : null);
  }
  return out;
}

function ema(closes: bigint[], period: number): (bigint | null)[] {
  const out: (bigint | null)[] = new Array(closes.length).fill(null);
  if (closes.length < period) return out;
  let prev = closes.slice(0, period).reduce((a, b) => a + b, 0n) / BigInt(period);
  out[period - 1] = prev;
  const den = BigInt(period + 1);
  for (let i = period; i < closes.length; i++) {
    prev = prev + ((closes[i] - prev) * 2n) / den;
    out[i] = prev;
  }
  return out;
}

function Candles({ bars, digits, overlays }: { bars: Bar[]; digits: number; overlays: Overlay[] }) {
  if (bars.length < 2) {
    return (
      <div className="h-[240px] grid place-items-center text-[12.5px] text-ink-3">
        <span className="flex items-center gap-2">
          <CandlestickChart className="size-4" aria-hidden /> No bars in range
        </span>
      </div>
    );
  }

  const W = 720, H = 240, pad = 6;
  const n = bars.length;
  const val = (v: string | bigint) => Number(typeof v === "string" ? BigInt(v) : v) / 10 ** digits;
  const lo = Math.min(...bars.map((b) => val(b.l)));
  const hi = Math.max(...bars.map((b) => val(b.h)));
  const span = hi - lo || 1;
  const x = (i: number) => pad + (i / (n - 1)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
  const width = Math.max(1.5, (W - pad * 2) / n - 1.5);
  const closes = bars.map((b) => BigInt(b.c));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={240} role="img"
         aria-label={`Candlestick chart, ${n} bars, ${lo.toFixed(digits)} to ${hi.toFixed(digits)}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={pad} x2={W - pad} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)}
              stroke="var(--line)" strokeWidth="1" />
      ))}

      {/* Overlays under the candles: an average drawn on top hides the bar it describes. */}
      {overlays.map((o) => {
        if (o.kind === "LEVEL") {
          if (!o.priceMinor) return null;
          const p = val(o.priceMinor);
          if (p < lo || p > hi) return null;
          const yy = y(p);
          return (
            <g key={o.id}>
              <line x1={pad} x2={W - pad} y1={yy} y2={yy} stroke={`var(--cat-${o.colorSlot})`}
                    strokeWidth="1.2" strokeDasharray="5 3" />
              <text x={W - pad - 2} y={yy - 3} textAnchor="end" fontSize="10" fill={`var(--cat-${o.colorSlot})`}>
                {p.toFixed(digits)}
              </text>
            </g>
          );
        }
        const period = o.period ?? 20;
        const series = o.kind === "SMA" ? sma(closes, period) : ema(closes, period);
        const pts = series.map((v, i) => (v === null ? null : `${x(i)},${y(val(v))}`)).filter(Boolean).join(" ");
        if (!pts) return null;
        return <polyline key={o.id} points={pts} fill="none" stroke={`var(--cat-${o.colorSlot})`}
                         strokeWidth="1.4" strokeLinejoin="round" />;
      })}

      {bars.map((b, i) => {
        const up = val(b.c) >= val(b.o);
        const colour = up ? "var(--pos)" : "var(--neg)";
        const top = y(Math.max(val(b.o), val(b.c)));
        const bottom = y(Math.min(val(b.o), val(b.c)));
        const forming = i === n - 1;
        return (
          <g key={`${b.t}-${i}`}>
            <line x1={x(i)} x2={x(i)} y1={y(val(b.h))} y2={y(val(b.l))} stroke={colour} strokeWidth="1" />
            <rect
              x={x(i) - width / 2} y={top} width={width} height={Math.max(1, bottom - top)}
              // Up is hollow and down is filled — direction survives without colour.
              fill={up ? "none" : colour} stroke={colour} strokeWidth="1.2"
              // The forming candle is marked, so a bar still being written is not
              // mistaken for a closed one.
              opacity={forming ? 0.75 : 1}
            />
          </g>
        );
      })}
    </svg>
  );
}
