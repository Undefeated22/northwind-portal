import type { Metadata } from "next";
import Link from "next/link";
import { Eye, Scale, ShieldCheck, Gauge, LineChart, ArrowRight } from "lucide-react";
import { SITE } from "@/config/site";
import { Section, Container, CtaLink, Eyebrow } from "@/components/marketing/blocks";
import { TerminalPreview, type Bar } from "@/components/marketing/terminal-preview";
import { Ticker, type TickerItem } from "@/components/marketing/ticker";
import { marketData, cryptoUniverse, quoteEach } from "@/lib/providers/live-market-data";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";

// Prices on this page are live where a venue is connected, so it renders per
// request — a static build would freeze the build-time price into the HTML.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // `absolute` so no parent template appends the brand a second time.
  title: { absolute: `${SITE.name} — ${SITE.tagline}` },
  description: SITE.description,
  alternates: { canonical: "/" },
};

const HOUR = 3_600_000;
const CHART_SYMBOL = "BTCUSD";
/** Coins featured on the homepage, by 24h venue volume. /markets lists all of them. */
const FEATURED_CRYPTO = 6;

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

const CLASS_LABEL: Record<string, string> = {
  FX: "Forex", METALS: "Metals", INDICES: "Indices", CRYPTO: "Crypto", ENERGY: "Energy", SHARES: "Shares",
};

/** Hourly bars over a window ending now, and the change across it. */
async function hourly(symbol: string, hours: number) {
  try {
    return { ok: true as const, ...(await hourlyBars(symbol, hours)) };
  } catch {
    // A symbol whose venue is not answering is left off the page, not drawn
    // from a stale or empty series.
    return { ok: false as const, bars: [] as Bar[], digits: 2, last: 0, changePct: 0 };
  }
}

async function hourlyBars(symbol: string, hours: number) {
  const end = Math.floor(Date.now() / HOUR) * HOUR + HOUR;
  const to = new Date(end);
  const from = new Date(end - hours * HOUR);
  const c = await marketData.getCandles(symbol, "H1", from, to, { limit: hours });
  const k = 10 ** c.digits;
  const bars: Bar[] = c.bars.map((b) => ({
    o: Number(b.open) / k, h: Number(b.high) / k, l: Number(b.low) / k, c: Number(b.close) / k,
  }));
  const first = bars[0]?.o ?? 0;
  const last = bars.at(-1)?.c ?? first;
  return { bars, digits: c.digits, last, changePct: first ? ((last - first) / first) * 100 : 0 };
}

export default async function HomePage() {
  // What is actually offered, as /markets lists it. The feed knows more symbols
  // than the platform trades; a count or ticker drawn from the feed would claim
  // instruments a visitor cannot open.
  const offered = await db.instrument.findMany({
    where: { isActive: true },
    orderBy: [{ assetClass: "asc" }, { symbol: "asc" }],
    select: { symbol: true, displayName: true, assetClass: true },
  });
  // The homepage FEATURES a selection: every non-crypto market plus the most
  // traded coins. Charting the whole catalogue here would be hundreds of venue
  // requests per page view; /markets carries the full list.
  const universe = await cryptoUniverse().catch(() => new Map<string, { quoteVolume: number }>());
  const volume = (s: string) => universe.get(s)?.quoteVolume ?? 0;
  const featured = [
    ...offered.filter((i) => i.assetClass !== "CRYPTO"),
    ...offered
      .filter((i) => i.assetClass === "CRYPTO")
      .sort((a, b) => volume(b.symbol) - volume(a.symbol))
      .slice(0, FEATURED_CRYPTO),
  ];
  const symbols = featured.map((i) => i.symbol);

  const [chart, quotes, feed, ...series] = await Promise.all([
    hourly(CHART_SYMBOL, 60),
    quoteEach(symbols),
    marketData.getInstruments(),
    ...symbols.map((s) => hourly(s, 24)),
  ]);
  const quoteBy = new Map(quotes.map((q) => [q.symbol, q]));
  const spreadBy = new Map(feed.map((f) => [f.symbol, f.typicalSpreadPoints]));
  const px = (m: { minor: bigint; scale?: number }) => (Number(m.minor) / 10 ** (m.scale ?? 2)).toFixed(m.scale ?? 2);

  // Only what answered is shown. A symbol whose venue failed this render is
  // absent rather than drawn from an empty or stale series.
  const shown = featured.flatMap((ins, i) => (series[i].ok ? [{ ins, s: series[i] }] : []));
  const ticker: TickerItem[] = shown.map(({ ins, s }) => ({
    symbol: ins.symbol,
    price: s.last.toFixed(s.digits),
    changePct: s.changePct,
  }));
  const chartQuote = quoteBy.get(CHART_SYMBOL);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE.name,
    url: SITE.url,
    description: SITE.description,
    disambiguatingDescription: SITE.disclosure,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* ── hero ─────────────────────────────────────────────── */}
      <section className="border-b border-line bg-surface">
        <Container className="grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="flex flex-col gap-6">
            <Eyebrow>Multi-asset trading platform</Eyebrow>
            <h1 className="display text-[clamp(36px,5.2vw,60px)] text-ink">Markets, without the theatre</h1>
            <p className="text-[17.5px] text-ink-2 leading-relaxed max-w-[50ch]">{SITE.description}</p>
            <div className="flex flex-wrap items-center gap-3">
              <CtaLink href="/register">Open an account</CtaLink>
              <CtaLink href="/platforms" variant="secondary">Explore the platform</CtaLink>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-4 border-y border-line divide-x divide-line mt-2">
              {[
                [String(offered.length), "Instruments"],
                [String(new Set(offered.map((i) => i.assetClass)).size), "Asset classes"],
                ["4", "Crypto funding rails"],
                ["24/7", "Crypto sessions"],
              ].map(([v, l]) => (
                <div key={l} className="flex flex-col-reverse gap-0.5 py-3 px-3 first:pl-0">
                  <dt className="text-[12px] text-ink-3">{l}</dt>
                  <dd className="text-[20px] font-semibold tabular-nums text-ink font-[family-name:var(--font-mono)]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <TerminalPreview
            symbol={CHART_SYMBOL}
            digits={chart.digits}
            bars={chart.bars}
            watch={ticker}
            bid={chartQuote ? px(chartQuote.bid) : "—"}
            ask={chartQuote ? px(chartQuote.ask) : "—"}
            spread={chartQuote?.spreadPoints ?? 0}
          />
        </Container>
      </section>

      <Ticker items={ticker} />

      {/* ── markets ──────────────────────────────────────────── */}
      <Section
        eyebrow="Markets"
        title="Every instrument, with its terms in the open"
        lede="The contract, the typical spread and the current price — on the homepage, before you have an account."
      >
        <div className="reveal overflow-hidden rounded-card border border-line bg-surface shadow-e1">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[13.5px]">
              <caption className="sr-only">Offered instruments with indicative prices</caption>
              <thead>
                <tr className="border-b border-line bg-sunken/60">
                  {["Instrument", "Class", "Bid", "Ask", "Spread", "24h"].map((h, i) => (
                    <th key={h} scope="col" className={cn("label !text-[10px] px-4 py-2.5", i < 2 ? "text-left" : "text-right")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map(({ ins, s }) => {
                  const q = quoteBy.get(ins.symbol);
                  const chg = s.changePct;
                  return (
                    <tr key={ins.symbol} className="border-b border-line last:border-0 hover:bg-sunken/50 transition-colors">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-ink">{ins.symbol}</span>
                        <span className="ml-2 text-ink-3 text-[12.5px]">{ins.displayName}</span>
                      </td>
                      <td className="px-4 py-3 text-ink-2">{CLASS_LABEL[ins.assetClass] ?? ins.assetClass}</td>
                      <td className="px-4 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink">{q ? px(q.bid) : "—"}</td>
                      <td className="px-4 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink">{q ? px(q.ask) : "—"}</td>
                      <td className="px-4 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">{spreadBy.get(ins.symbol) ?? "—"} pts</td>
                      <td className={cn("px-4 py-3 text-right font-[family-name:var(--font-mono)] tabular-nums", chg >= 0 ? "text-pos" : "text-neg")}>
                        {chg >= 0 ? "▲ +" : "▼ −"}{Math.abs(chg).toFixed(2)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="border-t border-line px-4 py-2.5 text-[12px] text-ink-3">
            Prices are indicative and not executable. Bitcoin, euro/dollar and gold are priced from live market data.
          </p>
        </div>
        <CtaLink href="/markets" variant="quiet">Full contract specifications</CtaLink>
      </Section>

      {/* ── principles ───────────────────────────────────────── */}
      <Section
        className="bg-surface border-y border-line"
        eyebrow="Why Northwind"
        title="Built by reading what goes wrong"
        lede="Most brokerage portals bury the number that matters and surface the one that flatters. These four decisions are the difference."
      >
        <div className="grid gap-px overflow-hidden rounded-card border border-line bg-line sm:grid-cols-2">
          {PILLARS.map((p) => (
            <article key={p.title} className="reveal group flex flex-col gap-3 bg-surface p-6">
              <span className="grid place-items-center size-9 rounded-control bg-accent-soft text-accent">
                <p.icon className="size-[18px]" aria-hidden />
              </span>
              <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-ink">{p.title}</h3>
              <p className="text-[14px] text-ink-2 leading-relaxed">{p.body}</p>
              <Link href={p.href} className="mt-auto pt-1 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-accent w-fit">
                Read more <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </article>
          ))}
        </div>
      </Section>

      {/* ── demo CTA ─────────────────────────────────────────── */}
      <section className="py-14 sm:py-20">
        <Container>
          <div className="reveal grid gap-8 overflow-hidden rounded-overlay border border-term-line bg-term-bg p-8 sm:p-12 text-term-ink lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="flex flex-col gap-4 max-w-[60ch]">
              <h2 className="display text-[clamp(26px,3.4vw,40px)]">Start with a demo account</h2>
              <p className="text-[16px] leading-relaxed text-term-ink-2">
                A demo account funds instantly with virtual capital and behaves exactly like a live account — same interface,
                same data, same latency. Nothing is at risk while you decide whether the platform suits you.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/register"
                className="inline-flex items-center gap-2 h-11 px-5 rounded-control bg-brand text-[14.5px] font-medium text-white hover:brightness-110 transition-[filter]"
              >
                Create an account <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link
                href="/accounts"
                className="inline-flex items-center h-11 px-5 rounded-control border border-term-line text-[14.5px] font-medium text-term-ink hover:bg-term-panel transition-colors"
              >
                Compare account types
              </Link>
            </div>
          </div>
        </Container>
      </section>

      {/* The risk statement appears in the body of the page, not only in the footer. */}
      <Section className="bg-warn-soft border-t border-line">
        <div className="flex gap-4 max-w-[80ch]">
          <LineChart className="size-6 text-warn shrink-0 mt-0.5" aria-hidden />
          <div className="flex flex-col gap-2">
            <h2 className="text-[18px] font-semibold text-ink">Leverage cuts both ways</h2>
            <p className="text-[14.5px] text-ink-2 leading-relaxed">{SITE.riskWarning}</p>
            <p className="text-[14px] text-ink-2 leading-relaxed">
              At 1:200, a move of half a percent against a fully-margined position removes the entire margin
              backing it. Higher leverage does not raise your expected return — it shortens the distance to a
              stop-out.
            </p>
            <Link href="/legal/risk-disclosure" className="text-[14px] font-medium text-accent hover:underline underline-offset-4 w-fit pt-1">
              Read the full risk disclosure
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
