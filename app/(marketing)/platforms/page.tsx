import type { Metadata } from "next";
import { Monitor, Smartphone, LineChart, Newspaper, CalendarClock, Users, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { Hero, Section, CtaLink, Card } from "@/components/marketing/blocks";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = {
  title: "Platforms",
  description: "One trading interface across web, desktop and mobile — with research, news and the calendar built in rather than bolted on.",
  alternates: { canonical: "/platforms" },
};

const TOOLS = [
  { icon: LineChart, title: "Charting", body: "Candlesticks in our own type and colour, up and down separated by fill rather than hue alone, with moving averages and price levels you place once and find again on every visit." },
  { icon: Newspaper, title: "Research", body: "Analyst ideas with entry, target and stop, each labelled with its source, its timestamp and its limitations." },
  { icon: CalendarClock, title: "Economic calendar", body: "Scheduled releases with forecast and previous, narrowed to the currencies your accounts and open positions are exposed to." },
  { icon: Users, title: "Copy trading", body: "A marketplace where every strategy shows its worst drawdown beside its return, ranked risk-adjusted by default." },
];

export default async function PlatformsPage() {
  const downloads = await db.download.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true, name: true, platformKind: true,
      releases: { where: { isCurrent: true }, select: { version: true, releasedAt: true, sizeBytes: true } },
    },
  });

  return (
    <>
      <Hero
        eyebrow="Platforms"
        title="One product, not four embedded ones"
        lede="Charting, research, news and the calendar run inside the same interface, with the same theme and the same shortcuts. Nothing opens in a frame that looks like a different website."
        actions={
          <>
            <CtaLink href="/register">Try it on a demo account</CtaLink>
            <CtaLink href="/pricing" variant="secondary">See what it costs</CtaLink>
          </>
        }
      />

      <Section title="What's built in">
        <div className="grid gap-4 sm:grid-cols-2">
          {TOOLS.map((t) => (
            <article key={t.title} className="flex gap-4 rounded-[10px] border border-line bg-surface p-5 shadow-e1">
              <span className="grid place-items-center size-10 rounded-[10px] bg-accent-soft text-accent shrink-0">
                <t.icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="text-[15.5px] font-semibold text-ink">{t.title}</h3>
                <p className="text-[13.5px] text-ink-2 leading-relaxed mt-1">{t.body}</p>
              </div>
            </article>
          ))}
        </div>
      </Section>

      {/* A real product decision, stated plainly, because it is a differentiator. */}
      <Section className="bg-surface border-y border-line">
        <div className="flex gap-4 max-w-[76ch]">
          <ShieldCheck className="size-6 text-pos shrink-0 mt-0.5" aria-hidden />
          <div className="flex flex-col gap-2">
            <h2 className="text-[19px] font-semibold text-ink">We never ask for your trading password</h2>
            <p className="text-[14px] text-ink-2 leading-relaxed">
              It is common for a portal to embed a third-party tool that asks you to type your platform login and
              password into a frame the portal does not control. We do not do that. Connecting a tool uses a
              short-lived session brokered on our servers and scoped to what that tool needs. There is no
              password field on the connection screen, by design.
            </p>
          </div>
        </div>
      </Section>

      <Section title="Where it runs" lede="The same account, the same data and the same layout on every surface.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {downloads.map((d) => {
            const r = d.releases[0];
            const Icon = d.platformKind === "DESKTOP" ? Monitor : Smartphone;
            return (
              <Card
                key={d.id}
                title={
                  <span className="flex items-center gap-2">
                    <Icon className="size-4 text-ink-3" aria-hidden />
                    {d.name}
                  </span>
                }
                body={
                  r
                    ? `Version ${r.version}, released ${formatDate(r.releasedAt)} · ${(Number(r.sizeBytes) / 1_000_000).toFixed(0)} MB`
                    : "No published release."
                }
              />
            );
          })}
        </div>
        <p className="text-[13px] text-ink-3">
          Downloads are available from inside your account. Nothing is installable from this prototype.
        </p>
      </Section>
    </>
  );
}
