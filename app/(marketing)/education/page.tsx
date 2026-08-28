import type { Metadata } from "next";
import { BookOpen, Calculator, ShieldAlert, TrendingDown } from "lucide-react";
import { Hero, Section, CtaLink, Card } from "@/components/marketing/blocks";

export const metadata: Metadata = {
  title: "Education",
  description: "Straight explanations of leverage, margin, drawdown and cost — including the parts that argue against trading.",
  alternates: { canonical: "/education" },
};

const GUIDES = [
  { icon: Calculator, title: "How margin actually works", body: "Why a 1:200 account is not '200x your money', what free margin means, and the arithmetic of a stop-out.", minutes: 6 },
  { icon: TrendingDown, title: "Reading a drawdown", body: "Why peak-to-trough matters more than headline return, and why a 90% drawdown needs a 900% gain to recover.", minutes: 5 },
  { icon: ShieldAlert, title: "What leverage costs you", body: "The relationship between leverage, position size and the distance to a margin call — with worked examples.", minutes: 7 },
  { icon: BookOpen, title: "Spread, commission and swap", body: "The three costs on every position, when each one applies, and which account type is cheaper for your size.", minutes: 4 },
];

export default function EducationPage() {
  return (
    <>
      <Hero
        eyebrow="Education"
        title="The arithmetic, not the hype"
        lede="Most trading education exists to make trading look easy. These explain the mechanics honestly, including the parts that should give you pause."
      />

      <Section title="Guides">
        <div className="grid gap-4 sm:grid-cols-2">
          {GUIDES.map((g) => (
            <article key={g.title} className="flex gap-4 rounded-[10px] border border-line bg-surface p-5 shadow-e1">
              <span className="grid place-items-center size-10 rounded-[10px] bg-accent-soft text-accent shrink-0">
                <g.icon className="size-5" aria-hidden />
              </span>
              <div>
                <h3 className="text-[15.5px] font-semibold text-ink">{g.title}</h3>
                <p className="text-[13.5px] text-ink-2 leading-relaxed mt-1">{g.body}</p>
                <p className="text-[12px] text-ink-4 mt-2">{g.minutes} minute read</p>
              </div>
            </article>
          ))}
        </div>
        <p className="text-[13px] text-ink-3">
          Article content is not written in this prototype. The topics above are the ones a client actually
          needs before funding an account.
        </p>
      </Section>

      {/* An education page that never argues against the product is advertising. */}
      <Section className="bg-warn-soft border-y border-line">
        <div className="flex flex-col gap-3 max-w-[76ch]">
          <h2 className="text-[19px] font-semibold text-ink">Trading may not be for you</h2>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Across the industry, most retail accounts trading leveraged products lose money. That is a
            structural fact, not a reflection on any one platform, and no amount of tooling changes it.
          </p>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            If you are considering trading with money you cannot afford to lose, borrowing to fund an account,
            or trying to recover a previous loss, the honest advice is to stop. A demo account costs nothing
            and answers most questions without any of the risk.
          </p>
          <CtaLink href="/legal/risk-disclosure" variant="quiet">Read the full risk disclosure</CtaLink>
        </div>
      </Section>
    </>
  );
}
