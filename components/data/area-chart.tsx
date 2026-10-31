"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export type Point = { t: number; v: number };

/**
 * Single series — the title names it, so there is no legend box.
 * Ships with a crosshair and tooltip by default; an HTML chart is interactive.
 */
/**
 * How to render a value — a DESCRIPTOR, not a function.
 *
 * `AreaChart` is a client component, and a function cannot cross the
 * server/client boundary: passing `valueFormat={(v) => ...}` from a server
 * component is a runtime error, not a type error. Same reason `ColumnMeta`
 * exists for the table.
 */
export type ValueFormat =
  | { kind: "money"; currency?: string; scale?: number }
  | { kind: "percent"; digits?: number }
  | { kind: "plain"; digits?: number };

function render(value: number, format: ValueFormat): string {
  switch (format.kind) {
    case "money":
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: format.currency ?? "USD",
        minimumFractionDigits: format.scale ?? 2,
        maximumFractionDigits: format.scale ?? 2,
      }).format(value);
    case "percent":
      return `${value.toFixed(format.digits ?? 2)}%`;
    default:
      return value.toLocaleString("en-US", {
        minimumFractionDigits: format.digits ?? 2,
        maximumFractionDigits: format.digits ?? 2,
      });
  }
}

const shortDate = (t: number) =>
  new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(new Date(t));

export function AreaChart({
  data, height = 220, format = { kind: "money" }, className, tone = "accent",
}: {
  data: Point[];
  height?: number;
  format?: ValueFormat;
  className?: string;
  tone?: "accent" | "auto";
}) {
  const ref = React.useRef<SVGSVGElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  const [w, setW] = React.useState(720);

  React.useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const padL = 8, padR = 8, padT = 10, padB = 22;
  const lo = Math.min(...data.map((d) => d.v));
  const hi = Math.max(...data.map((d) => d.v));
  const span = hi - lo || 1;
  const headroom = span * 0.12;

  const x = (i: number) => padL + (i / (data.length - 1)) * (w - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo + headroom / 2) / (span + headroom)) * (height - padT - padB);

  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(d.v).toFixed(2)}`).join(" ");
  const area = `${line} L${x(data.length - 1).toFixed(2)},${height - padB} L${padL},${height - padB} Z`;

  const rising = data[data.length - 1].v >= data[0].v;
  const stroke = tone === "accent" ? "var(--accent)" : rising ? "var(--pos)" : "var(--neg)";

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = e.clientX - rect.left;
    const i = Math.round(((rel - padL) / (w - padL - padR)) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  const hp = hover !== null ? data[hover] : null;

  return (
    <div className={cn("relative", className)}>
      <svg
        ref={ref}
        width="100%"
        height={height}
        viewBox={`0 0 ${w} ${height}`}
        preserveAspectRatio="none"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label={`Series over time, ${render(data[0].v, format)} to ${render(data[data.length - 1].v, format)}`}
        className="touch-none"
      >
        <defs>
          <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={stroke} stopOpacity="0.18" />
            <stop offset="100%" stopColor={stroke} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* recessive grid */}
        {[0, 0.5, 1].map((f) => (
          <line
            key={f}
            x1={padL} x2={w - padR}
            y1={padT + f * (height - padT - padB)} y2={padT + f * (height - padT - padB)}
            stroke="var(--line)" strokeWidth="1"
          />
        ))}

        <path d={area} fill="url(#area-fill)" />
        <path d={line} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

        {hp && (
          <>
            <line x1={x(hover!)} x2={x(hover!)} y1={padT} y2={height - padB} stroke="var(--ink-4)" strokeWidth="1" strokeDasharray="3 3" />
            {/* 2px surface ring keeps the marker readable over the fill */}
            <circle cx={x(hover!)} cy={y(hp.v)} r="4" fill={stroke} stroke="var(--surface)" strokeWidth="2" />
          </>
        )}
        <circle cx={x(data.length - 1)} cy={y(data[data.length - 1].v)} r="3.5" fill={stroke} stroke="var(--surface)" strokeWidth="2" />
      </svg>

      {hp && (
        <div
          className="pointer-events-none absolute top-1 z-10 rounded-control border border-line bg-raised px-2.5 py-1.5 shadow-e2"
          style={{
            left: `clamp(0px, ${x(hover!)}px - 50%, ${w - 130}px)`,
          }}
        >
          <p className="text-[11px] text-ink-3">{shortDate(hp.t)}</p>
          <p className="text-[13px] font-medium font-[family-name:var(--font-mono)] tabular-nums text-ink">
            {render(hp.v, format)}
          </p>
        </div>
      )}

      <div className="flex justify-between px-2 -mt-4 text-[10.5px] text-ink-4 font-[family-name:var(--font-mono)]">
        <span>{shortDate(data[0].t)}</span>
        <span>{shortDate(data[data.length - 1].t)}</span>
      </div>
    </div>
  );
}
