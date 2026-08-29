"use client";

import * as React from "react";
import { formatRelative } from "@/lib/format";

/**
 * A relative timestamp that survives hydration.
 *
 * "3 minutes ago" is computed from a clock, so a client component that is
 * server-rendered first produces one string on the server and another on the
 * client whenever the boundary moves between the two — React reports that as a
 * hydration mismatch and may discard the server HTML.
 *
 * useSyncExternalStore is the primitive for exactly this: it takes a separate
 * server snapshot, so the first paint matches the server byte for byte and the
 * browser's own value takes over after hydration. No setState in an effect, and
 * no render instant threaded through every page that shows a timestamp.
 */
export function RelativeTime({ at, className }: { at: Date | string; className?: string }) {
  const iso = typeof at === "string" ? at : at.toISOString();

  // Relative time goes stale on its own, so re-read it once a minute — finer
  // than any label this renders.
  const subscribe = React.useCallback((onChange: () => void) => {
    const id = setInterval(onChange, 60_000);
    return () => clearInterval(id);
  }, []);

  // Both snapshots return a string, and React compares with Object.is — equal
  // text is the same value, so an unchanged label does not re-render.
  const getSnapshot = React.useCallback(() => formatRelative(iso), [iso]);

  const text = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  return (
    <time dateTime={iso} className={className} suppressHydrationWarning>
      {text}
    </time>
  );
}
