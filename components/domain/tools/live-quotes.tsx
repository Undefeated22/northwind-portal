"use client";

import * as React from "react";
import { Radio, WifiOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/cn";

export type Tick = {
  symbol: string;
  bidMinor: string;
  askMinor: string;
  scale: number;
  spreadPoints: number;
  at: number;
};

/**
 * Subscribes to the quote stream and re-renders Market Watch as frames arrive.
 *
 * The server-rendered prices are the first paint; this takes over after
 * hydration. That order matters — the SSR provider is pinned to a fixed clock so
 * server and client agree on the first frame, and only then does the live clock
 * start moving things.
 *
 * A stale or dropped stream SAYS so. Showing the last price with no indication
 * that it stopped arriving is how someone trades on a number that is minutes old.
 */
export function LiveQuotes({
  initial, children,
}: {
  initial: Tick[];
  children: (ticks: Tick[], status: "live" | "connecting" | "stopped") => React.ReactNode;
}) {
  const [ticks, setTicks] = React.useState<Tick[]>(initial);
  const [status, setStatus] = React.useState<"live" | "connecting" | "stopped">("connecting");

  React.useEffect(() => {
    const source = new EventSource("/api/stream/quotes");

    const onTicks = (e: MessageEvent) => {
      try {
        setTicks(JSON.parse(e.data) as Tick[]);
        setStatus("live");
      } catch {
        setStatus("stopped");
      }
    };
    source.addEventListener("ticks", onTicks as EventListener);
    source.onopen = () => setStatus("live");
    source.onerror = () => {
      // EventSource retries on its own; say "connecting" rather than "live" so a
      // price that has stopped updating is never presented as current.
      setStatus(source.readyState === EventSource.CLOSED ? "stopped" : "connecting");
    };

    return () => {
      source.removeEventListener("ticks", onTicks as EventListener);
      source.close();
    };
  }, []);

  return <>{children(ticks, status)}</>;
}

/**
 * The stream's state, stated rather than implied by a colour.
 *
 * The age of the last price comes from RelativeTime rather than a Date.now() in
 * this body: a clock read during render is impure, and it would also freeze at
 * whatever the last render happened to be — which for a DEAD stream is exactly
 * when the number stops being true.
 */
export function StreamStatus({ status, at }: { status: "live" | "connecting" | "stopped"; at?: number }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {status === "stopped" ? (
        <Badge tone="warning">
          <WifiOff aria-hidden /> Not updating
        </Badge>
      ) : (
        <Badge tone={status === "live" ? "positive" : "neutral"}>
          <Radio aria-hidden /> {status === "live" ? "Live" : "Connecting"}
        </Badge>
      )}
      {status !== "live" && at ? (
        <span className={cn("text-[11px] text-ink-3")}>
          last price <RelativeTime at={new Date(at).toISOString()} />
        </span>
      ) : null}
    </span>
  );
}
