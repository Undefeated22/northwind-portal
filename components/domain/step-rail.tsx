import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export function StepRail({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2 overflow-x-auto" aria-label="Progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2 shrink-0">
            <span
              className={cn(
                "grid place-items-center size-5 rounded-full text-[10px] font-semibold shrink-0",
                done && "bg-pos text-white",
                active && "bg-accent text-accent-fg",
                !done && !active && "bg-sunken text-ink-4 border border-line",
              )}
              aria-current={active ? "step" : undefined}
            >
              {done ? <Check className="size-3" strokeWidth={3} aria-hidden /> : i + 1}
            </span>
            <span className={cn("text-[12.5px] whitespace-nowrap", active ? "text-ink font-medium" : done ? "text-ink-2" : "text-ink-4")}>
              {label}
            </span>
            {i < steps.length - 1 && <span className={cn("h-px w-6 shrink-0", done ? "bg-pos" : "bg-line-2")} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}
