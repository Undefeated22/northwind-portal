"use client";

import * as React from "react";
import { Check, AlertCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ActionResult } from "@/lib/admin/actions";
import { cn } from "@/lib/cn";

/**
 * Every back-office mutation goes through here, so each one communicates state:
 * idle, in flight, and what actually happened. A staff member must never be left
 * guessing whether an approval landed.
 */
export function ActionButton({
  run, children, confirm, variant = "secondary", size = "sm", className,
}: {
  run: () => Promise<ActionResult>;
  children: React.ReactNode;
  /** Shown in a confirm step for anything that moves money or locks an account. */
  confirm?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const [pending, startTransition] = React.useTransition();
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [armed, setArmed] = React.useState(false);

  const go = () =>
    startTransition(async () => {
      setResult(null);
      setResult(await run());
      setArmed(false);
    });

  if (confirm && armed) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className="text-[12px] text-ink-2">{confirm}</span>
        <Button variant="danger" size={size} disabled={pending} onClick={go}>
          {pending ? "Working…" : "Confirm"}
        </Button>
        <Button variant="quiet" size={size} onClick={() => setArmed(false)}>Cancel</Button>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        variant={variant}
        size={size}
        className={className}
        disabled={pending}
        onClick={confirm ? () => setArmed(true) : go}
      >
        {pending ? "Working…" : children}
      </Button>
      {result && (
        <span className={cn(
          "inline-flex items-center gap-1 text-[12px]",
          result.ok ? "text-pos" : "text-neg",
        )}>
          {result.ok ? <Check className="size-3.5" aria-hidden /> : <AlertCircle className="size-3.5" aria-hidden />}
          {result.ok ? (result.message ?? "Done") : result.error}
        </span>
      )}
    </span>
  );
}
