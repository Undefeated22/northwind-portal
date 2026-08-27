import { cn } from "@/lib/cn";

/**
 * Scaled to an explicit domain when one is given, so a grid of sparklines can be
 * compared. The reference drew every card to its own invisible scale, which made
 * the shapes look alike regardless of the numbers behind them.
 */
export function Sparkline({
  data, width = 72, height = 24, domain, tone = "auto", className, label,
}: {
  data: number[];
  width?: number;
  height?: number;
  domain?: [number, number];
  tone?: "auto" | "accent" | "neutral";
  className?: string;
  label?: string;
}) {
  if (data.length < 2) return <div style={{ width, height }} aria-hidden />;

  const [lo, hi] = domain ?? [Math.min(...data), Math.max(...data)];
  const span = hi - lo || 1;
  const pad = 2;
  const x = (i: number) => (i / (data.length - 1)) * (width - pad * 2) + pad;
  const y = (v: number) => height - pad - ((v - lo) / span) * (height - pad * 2);

  const line = data.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const area = `${line} L${x(data.length - 1).toFixed(2)},${height} L${x(0).toFixed(2)},${height} Z`;

  const rising = data[data.length - 1] >= data[0];
  const stroke =
    tone === "accent" ? "var(--accent)" : tone === "neutral" ? "var(--ink-4)" : rising ? "var(--pos)" : "var(--neg)";
  const id = `sp-${Math.abs(data[0] * 1000 | 0)}-${data.length}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn("overflow-visible", className)}
      role="img"
      aria-label={label ?? `Trend, ${rising ? "up" : "down"} over ${data.length} points`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.20" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* the endpoint is the value the reader is actually after */}
      <circle cx={x(data.length - 1)} cy={y(data[data.length - 1])} r="2" fill={stroke} stroke="var(--surface)" strokeWidth="1.5" />
    </svg>
  );
}
