import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Calculator, ShieldAlert, TrendingDown } from "lucide-react";
import { Hero, Section, CtaLink } from "@/components/marketing/blocks";
import { ARTICLES } from "@/lib/education";

const ICONS = {
  margin: Calculator,
  drawdown: TrendingDown,
  leverage: ShieldAlert,
  costs: BookOpen,
} as const;

export const metadata: Metadata = {
  title: "Education",
  description: "Straight explanations of leverage, margin, drawdown and cost — including the parts that argue against trading.",
  alternates: { canonical: "/education" },
};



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
          {ARTICLES.map((a) => {
            const Icon = ICONS[a.icon];
            return (
              <Link
                key={a.slug}
                href={`/education/${a.slug}`}
                className="group flex gap-4 rounded-[10px] border border-line bg-surface p-5 shadow-e1 hover:border-ink-4 transition-colors"
              >
                <span className="grid place-items-center size-10 rounded-[10px] bg-accent-soft text-accent shrink-0">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h3 className="text-[15.5px] font-semibold text-ink flex items-center gap-1.5">
                    {a.title}
                    <ArrowRight className="size-3.5 text-ink-4 group-hover:text-accent transition-colors" aria-hidden />
                  </h3>
                  <p className="text-[13.5px] text-ink-2 leading-relaxed mt-1">{a.summary}</p>
                  <p className="text-[12px] text-ink-4 mt-2">{a.minutes} minute read</p>
                </div>
              </Link>
            );
          })}
        </div>
        <p className="text-[13px] text-ink-3">
          Every figure in these is arithmetic you can redo, using this platform&rsquo;s own published costs
          and leverage. Where the honest answer is &ldquo;do not do this&rdquo;, they say so.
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
