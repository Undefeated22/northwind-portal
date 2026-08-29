import type { Metadata } from "next";
import { Trophy, Users, Info } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser, getPortfolio } from "@/lib/auth/dal";
import { JoinCompetitionButton } from "@/components/domain/engagement-buttons";
import { Countdown } from "@/components/domain/countdown";
import { PageHeader, Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { formatAmount, formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Competitions" };

const money = (minor: bigint) => formatAmount({ minor, currency: "USD", scale: 2 });

const SCORING: Record<string, string> = {
  RETURN: "Percentage return",
  RISK_ADJUSTED_RETURN: "Risk-adjusted return",
  VOLUME: "Traded volume",
};

/**
 * The instant this request rendered, handed to the countdown so its first paint
 * is correct. Read here rather than in the component body — a clock read during
 * render is impure even on the server.
 */
function renderInstant(): number {
  return Date.now();
}

export default async function CompetitionsPage() {
  const [user, portfolio] = await Promise.all([requireUser(), getPortfolio()]);
  const renderedAt = renderInstant();

  const competitions = await db.competition.findMany({
    where: { status: { in: ["LIVE", "UPCOMING", "ENDED", "SETTLED", "CANCELLED"] } },
    orderBy: [{ startsAt: "desc" }],
    select: {
      id: true, name: true, slug: true, status: true, startsAt: true, endsAt: true,
      prizePoolMinor: true, scoringMethod: true, cancellationReason: true,
      prizes: { orderBy: { tier: "asc" }, select: { tier: true, label: true, amountMinor: true, description: true } },
      participants: {
        orderBy: { rank: "asc" },
        take: 12,
        select: {
          id: true, rank: true, scoreBps: true, pnlMinor: true, volumeMinor: true,
          tradeCount: true, userId: true,
          user: { select: { profile: { select: { displayName: true } } } },
        },
      },
      _count: { select: { participants: true } },
    },
  });

  const current = competitions.find((c) => c.status === "LIVE" || c.status === "UPCOMING");
  const past = competitions.filter((c) => c !== current);

  if (!competitions.length) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Competitions" description="Trading competitions, prizes and leaderboards." />
        <div className="rounded-[10px] border border-line bg-surface shadow-e1">
          <EmptyState icon={Trophy} title="No competitions scheduled" description="New competitions are announced here and by notification." />
        </div>
      </div>
    );
  }

  const joined = current?.participants.some((p) => p.userId === user.id) ?? false;

  return (
    <div className="flex flex-col gap-7">
      <PageHeader title="Competitions" description="Trading competitions, prize tiers and live standings." />

      {current && (
        <>
          {/* Hero: status, countdown and prize pool — the three things anyone
              opening this page is actually asking. */}
          <section className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-6 p-5">
              <div className="flex flex-col gap-3 min-w-[260px]">
                <div className="flex items-center gap-2">
                  <Badge tone={current.status === "LIVE" ? "positive" : "accent"}>{current.status.toLowerCase()}</Badge>
                  <Badge tone="demo">Simulated</Badge>
                </div>
                <h2 className="text-[24px] font-semibold tracking-[-0.02em] text-ink">{current.name}</h2>
                <p className="text-[13px] text-ink-3">
                  {formatDate(current.startsAt)} — {formatDate(current.endsAt)} ·
                  ranked on {SCORING[current.scoringMethod]?.toLowerCase() ?? current.scoringMethod}
                </p>
                <Countdown
                  startsAt={current.startsAt.toISOString()}
                  endsAt={current.endsAt.toISOString()}
                  status={current.status}
                  nowMs={renderedAt}
                />
              </div>

              <div className="flex flex-col items-start gap-3">
                <div>
                  <p className="label">Prize pool</p>
                  <p className="text-[30px] leading-none font-semibold font-[family-name:var(--font-mono)] tabular-nums text-ink mt-1">
                    {money(current.prizePoolMinor)}
                    <span className="text-[14px] font-normal text-ink-3 ml-1.5">USD</span>
                  </p>
                </div>
                <p className="flex items-center gap-1.5 text-[13px] text-ink-3">
                  <Users className="size-4" aria-hidden />
                  {current._count.participants.toLocaleString("en-US")} entrants
                </p>
                {joined ? (
                  <Badge tone="positive">You are entered</Badge>
                ) : (
                  <JoinCompetitionButton
                    slug={current.slug}
                    accounts={portfolio.accounts
                      .filter((a) => a.kind === "LIVE")
                      .map((a) => ({ id: a.id, number: a.number, nickname: a.nickname }))}
                  />
                )}
              </div>
            </div>
          </section>

          {current.prizes.length > 0 && (
            <Section title="Prize tiers">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {current.prizes.map((p) => (
                  <div
                    key={p.tier}
                    className={cn(
                      "rounded-[10px] border bg-surface shadow-e1 p-4 flex flex-col gap-1.5",
                      p.tier === 1 ? "border-accent-line bg-accent-soft/30" : "border-line",
                    )}
                  >
                    <p className="label">{p.label}</p>
                    <p className="text-[20px] font-semibold font-[family-name:var(--font-mono)] tabular-nums text-ink">
                      {money(p.amountMinor)}
                    </p>
                    {p.description && <p className="text-[12px] text-ink-3">{p.description}</p>}
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Leaderboard" description="Standings as at the last scoring run. No scheduled scoring job runs in this prototype.">
            <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead>
                    <tr className="bg-sunken border-b border-line">
                      <th className="text-left label !text-[10px] px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left label !text-[10px] px-3 py-2.5">Trader</th>
                      <th className="text-right label !text-[10px] px-3 py-2.5">Score</th>
                      <th className="text-right label !text-[10px] px-3 py-2.5">P&amp;L</th>
                      <th className="text-right label !text-[10px] px-3 py-2.5">Volume</th>
                      <th className="text-right label !text-[10px] px-3 py-2.5">Trades</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.participants.map((p) => {
                      const isMe = p.userId === user.id;
                      return (
                        <tr
                          key={p.id}
                          className={cn(
                            "border-b border-line last:border-0",
                            // The current user is highlighted — the reference made
                            // you scan a list of strangers for your own name.
                            isMe ? "bg-accent-soft" : "hover:bg-sunken/60",
                          )}
                        >
                          <td className="px-3 py-2 font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                            {p.rank ?? "—"}
                          </td>
                          <td className={cn("px-3 py-2", isMe ? "text-accent font-medium" : "text-ink")}>
                            {isMe ? "You" : (p.user.profile?.displayName ?? "Entrant")}
                          </td>
                          <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink">
                            {(p.scoreBps / 100).toFixed(2)}%
                          </td>
                          <td className={cn(
                            "px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums",
                            p.pnlMinor >= 0n ? "text-pos" : "text-neg",
                          )}>
                            {money(p.pnlMinor)}
                          </td>
                          <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                            {(Number(p.volumeMinor) / 100).toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                            {p.tradeCount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </Section>
        </>
      )}

      {past.length > 0 && (
        <Section title="Past competitions">
          <ul className="flex flex-col gap-2">
            {past.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-[10px] border border-line bg-surface shadow-e1 px-4 py-3">
                <div className="min-w-[200px] flex-1">
                  <p className="text-[14px] font-medium text-ink">{c.name}</p>
                  <p className="text-[11.5px] text-ink-3">
                    {formatDate(c.startsAt)} — {formatDate(c.endsAt)} · {c._count.participants} entrants
                  </p>
                </div>
                <span className="font-[family-name:var(--font-mono)] tabular-nums text-[13px] text-ink-2">
                  {money(c.prizePoolMinor)} USD
                </span>
                <Badge tone={c.status === "CANCELLED" ? "negative" : "neutral"}>{c.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="flex gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 shadow-e1">
        <Info className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
        <p className="text-[12.5px] text-ink-2 leading-relaxed">
          Simulated competition. No prize is actually awarded and standings are generated data. Entering a real
          competition would put your own capital at risk.
        </p>
      </div>
    </div>
  );
}
