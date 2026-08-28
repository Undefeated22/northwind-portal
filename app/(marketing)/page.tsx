import type { Metadata } from "next";
import Link from "next/link";
import { Eye, Scale, ShieldCheck, Gauge, LineChart, ArrowRight } from "lucide-react";
import { SITE } from "@/config/site";
import { Hero, Section, Container, CtaLink, Card } from "@/components/marketing/blocks";
import { LivePrices } from "@/components/marketing/live-prices";
import { mockMarketDataProvider } from "@/lib/providers/market-data";

export const metadata: Metadata = {
  // `absolute` so no parent template appends the brand a second time.
  title: { absolute: `${SITE.name} — ${SITE.tagline}` },
  description: SITE.description,
  alternates: { canonical: "/" },
};

const WATCH = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "BTCUSD", "US500"];

/**
 * The pitch is the teardown.
 *
 * Every claim on this page is something the reference platform got wrong and
 * this one fixes — cost stated before you commit, risk shown beside return, one
 * interface rather than four embedded vendors. Marketing that describes real
 * product decisions ages better than marketing that describes feelings.
 */
const PILLARS = [
  {
    icon: Eye,
    title: "Costs stated before you commit",
    body: "Spread, commission, swap and the network fee are shown on the same screen as the decision — not discovered afterwards on a statement.",
    href: "/pricing",
  },
  {
    icon: Scale,
    title: "Risk shown beside return",
    body: "Every strategy in the copy marketplace displays its worst drawdown in the same size and weight as its return, and the default ranking is risk-adjusted.",
    href: "/markets",
  },
  {
    icon: Gauge,
    title: "One interface, not four",
    body: "Charting, research, news and the calendar run inside one product with one theme and one set of keyboard shortcuts.",
    href: "/platforms",
  },
  {
    icon: ShieldCheck,
    title: "Your credentials stay yours",
    body: "Connecting a tool never asks for your trading password. Sessions are brokered server-side and scoped to what the tool actually needs.",
    href: "/platforms",
  },
];

export default async function HomePage() {
  const quotes = await mockMarketDataProvider.getQuotes(WATCH);
  const rows = quotes.map((q) => ({
    symbol: q.symbol,
    bid: Number(q.bid.minor) / 10 ** (q.bid.scale ?? 2),
    ask: Number(q.ask.minor) / 10 ** (q.ask.scale ?? 2),
    digits: q.bid.scale ?? 2,
    spreadPoints: q.spreadPoints,
    open: q.sessionOpen,
  }));

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: SITE.url,
    description: SITE.description,
    disambiguatingDescription: SITE.prototypeNotice,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <Hero
        eyebrow="Trading platform"
        title="Markets, without the theatre"
        lede={SITE.description}
        actions={
          <>
            <CtaLink href="/register">Open an account</CtaLink>
            <CtaLink href="/platforms" variant="secondary">See the platform</CtaLink>
          </>
        }
      >
        <div className="pt-6">
          <LivePrices rows={rows} />
          <p className="text-[11.5px] text-ink-4 mt-2">
            Simulated prices for demonstration. Not a quote and not executable.
          </p>
        </div>
      </Hero>

      <Section
        title="Built by reading what goes wrong"
        lede="Most brokerage portals bury the number that matters and surface the one that flatters. These four decisions are the difference."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {PILLARS.map((p) => (
            <article key={p.title} className="flex flex-col gap-3 rounded-[10px] border border-line bg-surface p-5 shadow-e1">
              <span className="grid place-items-center size-9 rounded-[9px] bg-accent-soft text-accent">
                <p.icon className="size-4.5" aria-hidden />
              </span>
              <h3 className="text-[16px] font-semibold text-ink">{p.title}</h3>
              <p className="text-[13.5px] text-ink-2 leading-relaxed">{p.body}</p>
              <Link href={p.href} className="mt-auto pt-1 inline-flex items-center gap-1.5 text-[13px] text-accent hover:underline underline-offset-4 w-fit">
                Read more <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </article>
          ))}
        </div>
      </Section>

      <Section className="bg-surface border-y border-line" title="What you can trade">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Forex", "28 major, minor and exotic pairs, quoted to five decimal places."],
            ["Metals", "Gold and silver against the dollar and the euro."],
            ["Indices", "Cash and futures CFDs on the major global benchmarks."],
            ["Crypto", "Bitcoin, Ether and a short list of large-cap alternatives."],
            ["Energy", "Brent and WTI crude, plus natural gas."],
            ["Shares", "Single-stock CFDs on large caps in the US and Europe."],
          ].map(([title, body]) => (
            <Card key={title} title={title} body={body} />
          ))}
        </div>
        <CtaLink href="/markets" variant="quiet">See every instrument and its cost</CtaLink>
      </Section>

      <Section
        title="Start with a demo account"
        lede="A demo funds instantly with simulated capital and behaves exactly like a live account — same interface, same data, same latency. Nothing is at risk while you decide whether the platform suits you."
      >
        <div className="flex flex-wrap gap-3">
          <CtaLink href="/register">Create an account</CtaLink>
          <CtaLink href="/accounts" variant="secondary">Compare account types</CtaLink>
        </div>
      </Section>

      {/* The risk statement appears in the body of the page, not only in the footer. */}
      <Section className="bg-warn-soft border-t border-line">
        <div className="flex gap-4 max-w-[80ch]">
          <LineChart className="size-6 text-warn shrink-0 mt-0.5" aria-hidden />
          <div className="flex flex-col gap-2">
            <h2 className="text-[17px] font-semibold text-ink">Leverage cuts both ways</h2>
            <p className="text-[14px] text-ink-2 leading-relaxed">{SITE.riskWarning}</p>
            <p className="text-[13.5px] text-ink-2 leading-relaxed">
              At 1:200, a move of half a percent against a fully-margined position removes the entire margin
              backing it. Higher leverage does not raise your expected return — it shortens the distance to a
              stop-out.
            </p>
            <Link href="/legal/risk-disclosure" className="text-[13.5px] text-accent hover:underline underline-offset-4 w-fit pt-1">
              Read the full risk disclosure
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
