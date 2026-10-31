import type { Metadata } from "next";
import { Hero, Section, Container } from "@/components/marketing/blocks";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description: "Straight answers on funding, verification, leverage, costs and withdrawals.",
  alternates: { canonical: "/faq" },
};

const FAQ = [
  { q: "Is Northwind Markets regulated?", a: "No. Northwind Markets is not authorised by any financial regulator, does not accept deposits and does not hold client funds. Prices and account figures shown are illustrative." },
  { q: "What does it cost to trade?", a: "On a Standard account, the spread only — from 1.2 pips, with no commission. On Raw ECN, a tighter spread from 0.0 pips plus 3.50 USD per lot per side. Both costs scale with size, so neither becomes cheaper at some threshold: one standard lot costs 12.00 USD round turn on Standard against 7.00 plus the raw spread on Raw ECN, in the same proportion at 0.1 lots as at 50. What actually separates them is the minimum deposit: Standard opens at 50 USD, Raw ECN at 500." },
  { q: "How do I fund an account?", a: "In USDT, USDC, BTC or ETH. You choose the asset and network, we generate a deposit address, and funds credit once the network confirms. We charge nothing to deposit or withdraw — the only fee is the blockchain network's own, passed through at cost." },
  { q: "Why do I have to verify my identity?", a: "Anti-money-laundering rules require a broker to confirm who its clients are before handling their money. It takes about five minutes across five steps, and you can save your progress and come back." },
  { q: "Can I trade without verifying?", a: "You can open a demo account immediately and use every instrument and tool with virtual funds. A live account, and any deposit or withdrawal, requires verification first." },
  { q: "What leverage is available?", a: "Accounts open at 1:200. Higher tiers need a completed suitability assessment, because raising leverage is a risk decision rather than a feature upgrade. At 1:200 a 0.50% adverse move removes the margin behind a fully-margined position." },
  { q: "How long does a withdrawal take?", a: "Payouts are reviewed before release, and anything of 10,000 USD or more needs approval from two different members of staff. Once released, arrival depends on the network you chose — under a minute on some, around thirty on Bitcoin." },
  { q: "What happens if I lose more than I deposit?", a: "Leveraged products can produce losses that exceed your deposit. Positions are closed automatically when margin runs out, but in a fast market a gap can carry the loss past that point." },
  { q: "Is copy trading safe?", a: "No form of trading is safe. Copying a strategy exposes your capital to that strategy's drawdown, which is why every provider on the marketplace shows its worst peak-to-trough loss beside its return, and why the default ranking is risk-adjusted rather than by headline return." },
  { q: "Can I get my money out at any time?", a: "Settled funds not backing an open position can be withdrawn at any time. Funds held as margin become available once the position closes." },
];

export default function FaqPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQ.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <Hero
        eyebrow="FAQ"
        title="Frequently asked questions"
        lede="Including the answers that are not flattering."
      />

      <Section>
        <div className="flex flex-col divide-y divide-line max-w-[76ch] border-y border-line">
          {FAQ.map((f) => (
            <details key={f.q} className="group py-4">
              <summary className="flex items-start justify-between gap-4 cursor-pointer list-none">
                <h2 className="text-[15.5px] font-medium text-ink">{f.q}</h2>
                <span className="text-ink-3 text-[18px] leading-none shrink-0 mt-0.5 group-open:rotate-45 transition-transform" aria-hidden>+</span>
              </summary>
              <p className="text-[14px] text-ink-2 leading-relaxed mt-2.5 max-w-[68ch]">{f.a}</p>
            </details>
          ))}
        </div>
      </Section>

      <Section className="bg-surface border-t border-line">
        <Container className="!px-0">
          <p className="text-[13px] text-ink-3 max-w-[76ch] leading-relaxed">{SITE.riskWarning}</p>
        </Container>
      </Section>
    </>
  );
}
