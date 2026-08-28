"use client";

import * as React from "react";

/**
 * A countdown with real states.
 *
 * The reference's competition had ended and its countdown still rendered
 * 00/00/00/00 — it had no ended state, it simply ran out of numbers. Here the
 * component decides between upcoming, live, ending soon and ended, and says so
 * in words as well as digits.
 */
type Phase = "upcoming" | "live" | "ending-soon" | "ended";

export function Countdown({
  startsAt, endsAt, status, nowMs,
}: {
  startsAt: string;
  endsAt: string;
  status: string;
  /**
   * The instant the server rendered at. Passing it in means the first paint is
   * already correct and the effect only has to start an interval — no
   * synchronous setState in the effect body, and no hydration mismatch.
   */
  nowMs: number;
}) {
  const [now, setNow] = React.useState(nowMs);
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);

  const phase: Phase =
    status === "ENDED" || status === "SETTLED" || status === "CANCELLED" || now >= end
      ? "ended"
      : now < start
        ? "upcoming"
        : end - now < 48 * 3_600_000
          ? "ending-soon"
          : "live";

  if (phase === "ended") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-[20px] font-semibold text-ink">This competition has finished</p>
        <p className="text-[13px] text-ink-3">
          Ended {new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" }).format(end)}
          {status === "SETTLED" && " · prizes paid"}
          {status === "CANCELLED" && " · cancelled before completion"}
        </p>
      </div>
    );
  }

  const target = phase === "upcoming" ? start : end;
  const remain = Math.max(0, target - now);
  const d = Math.floor(remain / 86_400_000);
  const h = Math.floor((remain % 86_400_000) / 3_600_000);
  const m = Math.floor((remain % 3_600_000) / 60_000);
  const s = Math.floor((remain % 60_000) / 1000);

  return (
    <div className="flex flex-col gap-2">
      <p className="label">
        {phase === "upcoming" ? "Starts in" : phase === "ending-soon" ? "Ending soon — closes in" : "Closes in"}
      </p>
      <div className="flex items-end gap-2" role="timer" aria-live="off">
        {[[d, "days"], [h, "hours"], [m, "min"], [s, "sec"]].map(([v, l]) => (
          <div key={l as string} className="flex flex-col items-center">
            <span className="text-[26px] leading-none font-semibold font-[family-name:var(--font-mono)] tabular-nums text-ink">
              {String(v).padStart(2, "0")}
            </span>
            <span className="text-[10.5px] text-ink-3 mt-1">{l as string}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
