import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const badge = cva(
  "inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium " +
    "font-[family-name:var(--font-mono)] whitespace-nowrap [&_svg]:size-3",
  {
    variants: {
      tone: {
        neutral: "bg-sunken text-ink-3 border border-line",
        accent: "bg-accent-soft text-accent border border-accent-line",
        positive: "bg-pos-soft text-pos",
        negative: "bg-neg-soft text-neg",
        warning: "bg-warn-soft text-warn",
        /** reserved for simulated data — never used for anything else */
        demo: "bg-demo-soft text-demo",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badge({ tone }), className)} {...props} />;
}
