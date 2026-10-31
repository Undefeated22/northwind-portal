import { cn } from "@/lib/cn";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-control bg-sunken", className)} aria-hidden />;
}

/** Table skeleton at the real column count and row height — never a spinner. */
export function TableSkeleton({ rows = 8, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-line" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading records</span>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4" style={{ height: "var(--row-h)" }}>
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cn("h-3", c === 0 ? "w-28" : c === cols - 1 ? "w-16 ml-auto" : "w-20")} />
          ))}
        </div>
      ))}
    </div>
  );
}
