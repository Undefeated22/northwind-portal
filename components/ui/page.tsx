import * as React from "react";
import { cn } from "@/lib/cn";

/** Page title block. Full contrast — the reference set these in pale blue on near-white. */
export function PageHeader({
  title, description, actions, children, className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-ink leading-tight">{title}</h1>
          {description && <p className="text-[13.5px] text-ink-3 mt-1 max-w-[70ch]">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
      {children}
    </header>
  );
}

export function Section({
  title, description, actions, children, className,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("flex flex-col gap-3", className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-ink tracking-[-0.01em]">{title}</h2>}
            {description && <p className="text-[12.5px] text-ink-3 mt-0.5">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
