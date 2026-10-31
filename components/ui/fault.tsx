"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "./button";

/**
 * What an error boundary shows. The message is never rendered — in production
 * Next replaces it anyway, and in development it can carry a query or a row.
 * The digest is the reference support can match against the server log.
 */
export function Fault({ digest, retry, full }: { digest?: string; retry: () => void; full?: boolean }) {
  return (
    <div className={full ? "min-h-dvh grid place-items-center bg-surface px-6" : "py-16 grid place-items-center"}>
      <div role="alert" className="flex max-w-[460px] flex-col items-center gap-4 text-center">
        <span className="grid place-items-center size-12 rounded-card bg-neg-soft text-neg">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.025em] text-ink">
          Something went wrong
        </h1>
        <p className="text-[15px] text-ink-2 leading-relaxed">
          This page could not load. Nothing you submitted was lost: an order, transfer or withdrawal either completed or
          did not start — check its history before trying it again.
        </p>
        {digest && (
          <p className="text-[12.5px] text-ink-3">
            Reference <code className="rounded-[4px] bg-sunken px-1.5 py-0.5 font-[family-name:var(--font-mono)]">{digest}</code>
          </p>
        )}
        <Button variant="primary" onClick={retry} className="mt-1">
          <RefreshCw aria-hidden /> Try again
        </Button>
      </div>
    </div>
  );
}
