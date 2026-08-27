import { cn } from "@/lib/cn";

/**
 * Five slots, direct-labelled with a legend — identity is never colour-alone.
 * Segments are separated by a 2px surface gap so adjacent arcs stay distinct.
 */
export function AllocationDonut({
  data, size = 132, thickness = 16, className,
}: {
  data: readonly { label: string; value: number; slot: number }[];
  size?: number;
  thickness?: number;
  className?: string;
}) {
  const total = data.reduce((n, d) => n + d.value, 0) || 1;
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const gap = 2;

  // Offsets are precomputed, not accumulated inside the map. Mutating a
  // variable while rendering is impure: React may re-run the render, and a
  // half-advanced accumulator draws the wrong arcs.
  const arcs: { label: string; slot: number; len: number; offset: number }[] = [];
  let running = 0;
  for (const d of data) {
    const len = (d.value / total) * c;
    arcs.push({ label: d.label, slot: d.slot, len, offset: running });
    running += len;
  }

  return (
    <div className={cn("flex items-center gap-5 flex-wrap", className)}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Exposure by asset class">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {arcs.map((d) => {
            const visible = Math.max(d.len - gap, 0);
            return (
              <circle
                key={d.label}
                cx={size / 2} cy={size / 2} r={r}
                fill="none"
                stroke={`var(--cat-${d.slot})`}
                strokeWidth={thickness}
                strokeDasharray={`${visible} ${c - visible}`}
                strokeDashoffset={-d.offset}
              />
            );
          })}
        </g>
      </svg>

      <ul className="flex flex-col gap-1.5 min-w-[150px]">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2 text-[12.5px]">
            <span className="size-2.5 rounded-[3px] shrink-0" style={{ background: `var(--cat-${d.slot})` }} aria-hidden />
            <span className="text-ink-2 flex-1">{d.label}</span>
            <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
              {d.value.toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
