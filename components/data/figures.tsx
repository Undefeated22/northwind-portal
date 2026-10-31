import * as React from "react";
import { ArrowDown, ArrowUp, Minus, type LucideIcon } from "lucide-react";
import { formatAmount, formatPercent, direction, type Money } from "@/lib/format";
import { cn } from "@/lib/cn";

/**
 * A signed figure. Direction is carried by a glyph AND an explicit sign, so the
 * meaning survives colour blindness, greyscale printing and forced-colours mode.
 */
export function DeltaValue({
  value, kind = "money", currency = "USD", className, size = "md",
}: {
  value: number;
  kind?: "money" | "percent";
  currency?: string;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const dir = direction(value);
  const Icon: LucideIcon = dir === "up" ? ArrowUp : dir === "down" ? ArrowDown : Minus;
  const text =
    kind === "percent"
      ? formatPercent(value, 2, true)
      : formatAmount({ minor: BigInt(Math.round(value * 100)), currency, scale: 2 }, { signed: true });

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-[family-name:var(--font-mono)] tabular-nums font-medium",
        size === "sm" && "text-[12px]",
        size === "md" && "text-[13px]",
        size === "lg" && "text-[15px]",
        dir === "up" && "text-pos",
        dir === "down" && "text-neg",
        dir === "flat" && "text-ink-3",
        className,
      )}
    >
      <Icon className={cn(size === "sm" ? "size-3" : "size-3.5")} strokeWidth={2.5} aria-hidden />
      {text}
    </span>
  );
}

export function MoneyValue({ value, className, signed }: { value: Money; className?: string; signed?: boolean }) {
  return (
    <span className={cn("font-[family-name:var(--font-mono)] tabular-nums", className)}>
      {formatAmount(value, { signed })}
    </span>
  );
}

/**
 * A headline number is a stat tile, not a chart. A sparkline appears only where
 * the shape over time actually adds information.
 */
export function StatTile({
  label, value, unit, delta, deltaKind = "percent", caption, sparkline, emphasis,
}: {
  label: string;
  value: string;
  unit?: string;
  delta?: number;
  deltaKind?: "money" | "percent";
  caption?: string;
  sparkline?: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        "@container flex flex-col gap-1.5 p-4 rounded-card border bg-surface shadow-e1",
        emphasis ? "border-accent-line bg-accent-soft/40" : "border-line",
      )}
    >
      <p className="label">{label}</p>
      <div className="flex items-end justify-between gap-3">
        {/* Scales with the TILE, not the viewport: the same tile is 150px wide in a
            six-up desktop row and in a two-up phone grid, and a six-figure balance
            has to fit both. The unit wraps rather than clipping. */}
        <p className="min-w-0 flex flex-wrap items-baseline gap-x-1 text-[clamp(17px,14cqi,24px)] leading-none font-semibold tracking-[-0.02em] font-[family-name:var(--font-mono)] tabular-nums text-ink">
          <span>{value}</span>
          {unit && <span className="text-[12px] font-normal tracking-normal text-ink-3">{unit}</span>}
        </p>
        {sparkline && <div className="shrink-0 pb-0.5">{sparkline}</div>}
      </div>
      <div className="flex items-center gap-2 min-h-[18px]">
        {delta !== undefined && <DeltaValue value={delta} kind={deltaKind} size="sm" />}
        {caption && <span className="text-[11.5px] text-ink-3">{caption}</span>}
      </div>
    </div>
  );
}
