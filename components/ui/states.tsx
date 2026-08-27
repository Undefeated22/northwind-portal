import * as React from "react";
import { AlertTriangle, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/cn";

/**
 * Every empty state explains itself and offers a way forward.
 * `variant="filtered"` is the "no matches" case and is deliberately distinct
 * from "no records" — the reference collapsed both into the words "No Data".
 */
export function EmptyState({
  icon: Icon, title, description, action, secondary, variant = "empty", className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  secondary?: React.ReactNode;
  variant?: "empty" | "filtered";
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center px-6 py-14 gap-3", className)}>
      <div
        className={cn(
          "grid place-items-center size-12 rounded-[12px] border",
          variant === "filtered"
            ? "bg-warn-soft border-transparent text-warn"
            : "bg-sunken border-line text-ink-3",
        )}
      >
        <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      </div>
      <h3 className="text-[15px] font-semibold text-ink max-w-sm">{title}</h3>
      {description && <p className="text-[13px] text-ink-3 max-w-[46ch] leading-relaxed">{description}</p>}
      {(action || secondary) && (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {action}
          {secondary}
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-14 gap-3">
      <div className="grid place-items-center size-12 rounded-[12px] bg-neg-soft text-neg">
        <AlertTriangle className="size-5" strokeWidth={1.75} aria-hidden />
      </div>
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description && <p className="text-[13px] text-ink-3 max-w-[46ch] leading-relaxed">{description}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-1">
          <RefreshCw aria-hidden /> Try again
        </Button>
      )}
    </div>
  );
}
