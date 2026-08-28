import type { Metadata } from "next";
import { Megaphone, Check, CalendarClock } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { PageHeader, Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { OptInButton } from "@/components/domain/engagement-buttons";
import { EmptyState } from "@/components/ui/states";
import { formatDate, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Promotions" };

const TONE = {
  LIVE: "positive", SCHEDULED: "accent", PAUSED: "warning", ENDED: "neutral", DRAFT: "neutral",
} as const;

export default async function PromotionsPage() {
  const user = await requireUser();
  const [promotions, enrolled] = await Promise.all([
    db.promotion.findMany({
      where: { status: { in: ["LIVE", "SCHEDULED", "ENDED"] } },
      orderBy: [{ status: "asc" }, { startsAt: "desc" }],
      select: { id: true, title: true, slug: true, status: true, summary: true, terms: true, startsAt: true, endsAt: true },
    }),
    db.promotionEnrollment.findMany({
      where: { userId: user.id },
      select: { promotionId: true, status: true },
    }),
  ]);

  const mine = new Map(enrolled.map((e) => [e.promotionId, e.status]));
  const groups = [
    ["Active now", promotions.filter((p) => p.status === "LIVE")],
    ["Coming up", promotions.filter((p) => p.status === "SCHEDULED")],
    ["Finished", promotions.filter((p) => p.status === "ENDED")],
  ] as const;

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Promotions"
        description="Offers you are eligible for, what they require, and when they end."
      />

      {promotions.length === 0 && (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1">
          <EmptyState icon={Megaphone} title="No active promotions" description="Offers you are eligible for will appear here with their terms and end dates." />
        </div>
      )}

      {groups.map(([label, items]) =>
        items.length ? (
          <Section key={label} title={label}>
            <div className="grid gap-3 lg:grid-cols-2">
              {items.map((p) => {
                const status = mine.get(p.id);
                const ended = p.status === "ENDED";
                return (
                  <article key={p.id} className="flex flex-col rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
                    <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-line">
                      <h3 className="text-[15px] font-semibold text-ink">{p.title}</h3>
                      <Badge tone={TONE[p.status as keyof typeof TONE]}>{p.status.toLowerCase()}</Badge>
                    </div>
                    <div className="p-4 flex flex-col gap-3 flex-1">
                      <p className="text-[13.5px] text-ink-2 leading-relaxed">{p.summary}</p>

                      <p className="flex items-center gap-1.5 text-[12px] text-ink-3">
                        <CalendarClock className="size-3.5" aria-hidden />
                        {ended
                          ? `Ran ${formatDate(p.startsAt)} to ${p.endsAt ? formatDate(p.endsAt) : "—"}`
                          : p.endsAt
                            ? `Ends ${formatRelative(p.endsAt)} · ${formatDate(p.endsAt)}`
                            : `Started ${formatDate(p.startsAt)} · no end date`}
                      </p>

                      {/* Terms are on the card, not behind a link nobody opens. */}
                      <details className="rounded-[8px] border border-line bg-sunken/50 px-3 py-2">
                        <summary className="text-[12.5px] text-ink-2 cursor-pointer select-none">Terms</summary>
                        <p className="text-[12px] text-ink-3 leading-relaxed mt-2">{p.terms}</p>
                      </details>

                      <div className="mt-auto pt-1">
                        {status ? (
                          <span className="inline-flex items-center gap-1.5 text-[13px] text-pos font-medium">
                            <Check className="size-4" aria-hidden /> You are enrolled ({status.toLowerCase()})
                          </span>
                        ) : ended ? (
                          <span className="text-[13px] text-ink-3">This promotion has finished.</span>
                        ) : p.status === "SCHEDULED" ? (
                          <Button variant="secondary" size="md" disabled>Opens {formatRelative(p.startsAt)}</Button>
                        ) : (
                          <OptInButton promotionId={p.id} />
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </Section>
        ) : null,
      )}

      <p className="text-[12px] text-ink-3 max-w-[80ch]">
        Simulated promotions. Terms shown are illustrative and no credit, rebate or bonus is actually issued.
      </p>
    </div>
  );
}
