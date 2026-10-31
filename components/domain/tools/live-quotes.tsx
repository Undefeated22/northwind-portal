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
/**
 * Renders the market watch table itself rather than taking a render prop.
 *
 * A `children` function cannot cross the RSC boundary — a Server Component
 * cannot hand a function to a Client Component — and this file did exactly that.
 * It typechecked, linted, built and passed every check, then threw at runtime on
 * the one page it was on. AGENTS.md has a section on this and I walked into it
 * anyway, because I verified the stream with curl and never loaded the page.
 *
 * The client component owning its own markup is also simply the right shape:
 * the data lives here, so the table belongs here.
 */
export function LiveQuotes({ initial }: { initial: Tick[] }) {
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

  return (
    <>
      <div className="px-3 pt-2">
        <StreamStatus status={status} at={ticks[0]?.at} />
      </div>
      {/* The catalogue runs to hundreds of coins: the list scrolls inside the
          panel, with its header pinned, rather than stretching the page. */}
      <div className="max-h-[560px] overflow-y-auto">
      <table className="w-full text-[12.5px]">
        <thead className="sticky top-0 z-10 bg-surface">
          <tr className="border-b border-line">
            <th className="text-left label !text-[9.5px] px-3 py-1.5">Symbol</th>
            <th className="text-right label !text-[9.5px] px-2 py-1.5">Bid</th>
            <th className="text-right label !text-[9.5px] px-3 py-1.5">Spread</th>
          </tr>
        </thead>
        <tbody>
          {ticks.map((t) => (
            <tr key={t.symbol} className="border-b border-line last:border-0 hover:bg-sunken/60">
              <td className="px-3 py-1.5 font-medium text-ink">{t.symbol}</td>
              <td className="px-2 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                {price(BigInt(t.bidMinor), t.scale)}
              </td>
              <td className="px-3 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                {t.spreadPoints}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </>
  );
}

/** Minor units to a readable price, at the instrument's own scale. */
function price(minor: bigint, digits: number): string {
  const d = 10n ** BigInt(digits);
  const neg = minor < 0n;
  const a = neg ? -minor : minor;
  return `${neg ? "-" : ""}${a / d}.${(a % d).toString().padStart(digits, "0")}`;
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
