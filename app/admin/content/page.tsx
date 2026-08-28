import type { Metadata } from "next";
import { Gift, Megaphone, Trophy, Download } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { setPromotionStatus, setRewardStatus } from "@/lib/admin/actions";
import { ActionButton } from "@/components/admin/action-button";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { Badge } from "@/components/ui/badge";
import { formatAmount, formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Content" };

export default async function AdminContentPage() {
  const gate = await checkPermission("content.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const staff = gate.staff;
  const canWrite = staff.permissions.has("content.write");

  const [rewards, promotions, competitions, downloads] = await Promise.all([
    db.reward.findMany({
      orderBy: { pointsCost: "asc" },
      select: {
        id: true, title: true, kind: true, pointsCost: true, stock: true, status: true,
        category: { select: { name: true } }, _count: { select: { redemptions: true } },
      },
    }),
    db.promotion.findMany({
      orderBy: { startsAt: "desc" },
      select: { id: true, title: true, status: true, startsAt: true, endsAt: true, _count: { select: { enrollments: true } } },
    }),
    db.competition.findMany({
      orderBy: { startsAt: "desc" },
      select: { id: true, name: true, status: true, startsAt: true, endsAt: true, prizePoolMinor: true, _count: { select: { participants: true } } },
    }),
    db.download.findMany({
      select: { id: true, name: true, platformKind: true, releases: { where: { isCurrent: true }, select: { version: true, releasedAt: true } } },
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Content</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Rewards, promotions, competitions and platform builds.
          {canWrite ? " Status changes take effect on the client portal immediately." : " Read only for your role."}
        </p>
      </div>

      <Section title={`Rewards (${rewards.length})`}>
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {rewards.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12.5px]">
                <Gift className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                <span className="text-ink font-medium min-w-[180px] flex-1">{r.title}</span>
                <span className="text-ink-3">{r.category.name}</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{r.pointsCost.toLocaleString("en-US")} pts</span>
                <span className="text-ink-3">{r.stock === null ? "unlimited" : `${r.stock} left`}</span>
                <span className="text-ink-3">{r._count.redemptions} redeemed</span>
                <Badge tone={r.status === "ACTIVE" ? "positive" : r.status === "OUT_OF_STOCK" ? "warning" : "neutral"}>
                  {r.status.toLowerCase().replace(/_/g, " ")}
                </Badge>
                {canWrite && (
                  <ActionButton run={async () => { "use server"; return setRewardStatus(r.id, r.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE"); }}>
                    {r.status === "ACTIVE" ? "Archive" : "Activate"}
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title={`Promotions (${promotions.length})`}>
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {promotions.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12.5px]">
                <Megaphone className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                <span className="text-ink font-medium min-w-[200px] flex-1">{p.title}</span>
                <span className="text-ink-3">
                  {formatDate(p.startsAt)}{p.endsAt && ` — ${formatDate(p.endsAt)}`}
                </span>
                <span className="text-ink-3">{p._count.enrollments} enrolled</span>
                <Badge tone={p.status === "LIVE" ? "positive" : p.status === "SCHEDULED" ? "accent" : "neutral"}>
                  {p.status.toLowerCase()}
                </Badge>
                {canWrite && p.status !== "ENDED" && (
                  <ActionButton run={async () => { "use server"; return setPromotionStatus(p.id, p.status === "LIVE" ? "PAUSED" : "LIVE"); }}>
                    {p.status === "LIVE" ? "Pause" : "Go live"}
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title={`Competitions (${competitions.length})`}>
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <ul className="divide-y divide-line">
              {competitions.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[12.5px]">
                  <Trophy className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                  <span className="text-ink font-medium flex-1 min-w-[140px]">{c.name}</span>
                  <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                    {formatAmount({ minor: c.prizePoolMinor, currency: "USD", scale: 2 })}
                  </span>
                  <span className="text-ink-3">{c._count.participants} entrants</span>
                  <Badge tone={c.status === "LIVE" ? "positive" : c.status === "CANCELLED" ? "negative" : "neutral"}>
                    {c.status.toLowerCase()}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        <Section title={`Platform builds (${downloads.length})`}>
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <ul className="divide-y divide-line">
              {downloads.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-2.5 text-[12.5px]">
                  <Download className="size-3.5 text-ink-3 shrink-0" aria-hidden />
                  <span className="text-ink font-medium flex-1">{d.name}</span>
                  <Badge tone="neutral">{d.platformKind}</Badge>
                  <span className="font-[family-name:var(--font-mono)] text-ink-2">
                    v{d.releases[0]?.version ?? "—"}
                  </span>
                  <span className="text-ink-3">
                    {d.releases[0] ? formatDate(d.releases[0].releasedAt) : "no release"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Section>
      </div>
    </div>
  );
}
