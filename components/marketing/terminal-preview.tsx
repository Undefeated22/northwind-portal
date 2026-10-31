import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/cn";

export type Bar = { o: number; h: number; l: number; c: number };
export type WatchRow = { symbol: string; price: string; changePct: number };

/**
 * A drawn trading terminal: watchlist, candlestick chart and a price ticket.
 *
 * It is an ILLUSTRATION, not a control surface — nothing in it is focusable or
 * clickable, and the whole panel is one labelled image. It is dark in both themes,
 * as the platform screen it depicts is.
 */
export function TerminalPreview({
  symbol, digits, bars, watch, bid, ask, spread,
}: {
  symbol: string;
  digits: number;
  bars: Bar[];
  watch: WatchRow[];
  bid: string;
  ask: string;
  spread: number;
}) {
  const W = 560;
  const H = 260;
  const padR = 64;
  // With no bars (the venue did not answer) min/max of nothing is ±Infinity;
  // the chart is replaced by a notice rather than drawn from NaN.
  const drawable = bars.length > 1;
  const lo = drawable ? Math.min(...bars.map((b) => b.l)) : 0;
  const hi = drawable ? Math.max(...bars.map((b) => b.h)) : 1;
  const span = hi - lo || 1;
  const y = (v: number) => 12 + (1 - (v - lo) / span) * (H - 24);
  const step = (W - padR) / bars.length;
  const body = Math.max(2, step * 0.62);
  const last = bars.at(-1);
  const gridLines = [0.25, 0.5, 0.75].map((f) => lo + span * f);

  return (
    <div
      role="img"
      aria-label={`Illustration of the Web Trader: a ${symbol} hourly candlestick chart, a watchlist of ${watch.length} instruments and a bid/ask ticket.`}
      className="overflow-hidden rounded-overlay border border-term-line bg-term-bg text-term-ink shadow-e3"
    >
      <div aria-hidden>
        {/* title bar */}
        <div className="flex items-center gap-3 border-b border-term-line bg-term-panel px-4 h-10 text-[12px]">
          <span className="flex gap-1.5">
            <span className="size-2.5 rounded-full bg-term-line" />
            <span className="size-2.5 rounded-full bg-term-line" />
            <span className="size-2.5 rounded-full bg-term-line" />
          </span>
          <span className="font-semibold">Web Trader</span>
          <span className="text-term-ink-3">·</span>
          <span className="text-term-ink-2 font-[family-name:var(--font-mono)]">{symbol} · H1</span>
        </div>

        <div className="grid md:grid-cols-[200px_minmax(0,1fr)]">
          {/* watchlist */}
          <div className="hidden md:block border-r border-term-line">
            <div className="grid grid-cols-[1fr_auto] px-3 py-2 text-[10px] uppercase tracking-[.1em] text-term-ink-3 border-b border-term-line">
              <span>Symbol</span><span>Chg</span>
            </div>
            {watch.map((w) => {
              const up = w.changePct >= 0;
              return (
                <div
                  key={w.symbol}
                  className={cn(
                    "grid grid-cols-[1fr_auto] items-center px-3 py-2 border-b border-term-line/60 text-[12px]",
                    w.symbol === symbol && "bg-term-panel",
                  )}
                >
                  <span className="flex flex-col">
                    <span className="font-semibold">{w.symbol}</span>
                    <span className="text-term-ink-3 font-[family-name:var(--font-mono)] text-[11px]">{w.price}</span>
                  </span>
                  <span className={cn("inline-flex items-center gap-0.5 font-[family-name:var(--font-mono)] text-[11.5px] tabular-nums", up ? "text-term-pos" : "text-term-neg")}>
                    {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                    {up ? "+" : "−"}{Math.abs(w.changePct).toFixed(2)}%
                  </span>
                </div>
              );
            })}
          </div>

          {/* chart + ticket */}
          <div className="flex flex-col">
            <div className="flex items-center gap-1 px-3 h-9 border-b border-term-line text-[11px] font-[family-name:var(--font-mono)] text-term-ink-3">
              {["M5", "M15", "H1", "H4", "D1"].map((t) => (
                <span key={t} className={cn("px-2 py-0.5 rounded-[4px]", t === "H1" && "bg-term-panel text-term-ink")}>{t}</span>
              ))}
              <span className="ml-auto hidden sm:block min-w-0 truncate pl-3">O {last?.o.toFixed(digits)} · H {last?.h.toFixed(digits)} · L {last?.l.toFixed(digits)} · C {last?.c.toFixed(digits)}</span>
            </div>

            {drawable ? (
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
              {gridLines.map((g) => (
                <g key={g}>
                  <line x1="0" x2={W - padR} y1={y(g)} y2={y(g)} stroke="var(--term-line)" strokeWidth="1" />
                  <text x={W - padR + 6} y={y(g) + 3.5} fontSize="10" fill="var(--term-ink-3)" fontFamily="var(--font-plex-mono)">
                    {g.toFixed(digits)}
                  </text>
                </g>
              ))}
              {bars.map((b, i) => {
                const up = b.c >= b.o;
                const x = i * step + step / 2;
                const colour = up ? "var(--term-pos)" : "var(--term-neg)";
                return (
                  <g key={i}>
                    <line x1={x} x2={x} y1={y(b.h)} y2={y(b.l)} stroke={colour} strokeWidth="1" />
                    <rect
                      x={x - body / 2}
                      y={Math.min(y(b.o), y(b.c))}
                      width={body}
                      height={Math.max(1, Math.abs(y(b.o) - y(b.c)))}
                      fill={colour}
                    />
                  </g>
                );
              })}
              {last && (
                <g>
                  <line x1="0" x2={W - padR} y1={y(last.c)} y2={y(last.c)} stroke="var(--accent)" strokeDasharray="3 3" strokeWidth="1" />
                  <rect x={W - padR + 2} y={y(last.c) - 9} width={padR - 4} height="18" rx="3" fill="var(--brand)" />
                  <text x={W - padR + 6} y={y(last.c) + 4} fontSize="10.5" fill="#fff" fontFamily="var(--font-plex-mono)">
                    {last.c.toFixed(digits)}
                  </text>
                </g>
              )}
            </svg>
            ) : (
              <div className="grid h-[240px] place-items-center text-[12px] text-term-ink-3">Chart unavailable</div>
            )}

            <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 border-t border-term-line p-3">
              <div className="rounded-control border border-term-neg/40 bg-term-neg/10 px-3 py-2">
                <p className="text-[10px] uppercase tracking-[.1em] text-term-ink-3">Sell · Bid</p>
                <p className="font-[family-name:var(--font-mono)] text-[17px] font-semibold tabular-nums text-term-neg">{bid}</p>
              </div>
              <div className="grid place-items-center px-2 text-center">
                <p className="text-[10px] uppercase tracking-[.1em] text-term-ink-3">Spread</p>
                <p className="font-[family-name:var(--font-mono)] text-[13px] tabular-nums text-term-ink-2">{spread}</p>
              </div>
              <div className="rounded-control border border-term-pos/40 bg-term-pos/10 px-3 py-2 text-right">
                <p className="text-[10px] uppercase tracking-[.1em] text-term-ink-3">Buy · Ask</p>
                <p className="font-[family-name:var(--font-mono)] text-[17px] font-semibold tabular-nums text-term-pos">{ask}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
