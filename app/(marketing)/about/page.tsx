import type { Metadata } from "next";
import { Hero, Section, CtaLink } from "@/components/marketing/blocks";
import { SITE } from "@/config/site";

export const metadata: Metadata = {
  title: "About",
  description: "What this project is, how it was built, and what it deliberately does not claim.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <>
      <Hero
        eyebrow="About"
        title="What this is, stated plainly"
        lede="A working design prototype of a trading client portal, built end to end — interface, database, authentication, back office and all."
      />

      <Section>
        <div className="flex flex-col gap-6 max-w-[70ch]">
          <div className="flex flex-col gap-2">
            <h2 className="text-[19px] font-semibold text-ink">The premise</h2>
            <p className="text-[14.5px] text-ink-2 leading-relaxed">
              Brokerage portals tend to share the same weaknesses: costs that surface only after the fact,
              performance figures that show return without the risk taken to earn it, and a shell wrapped around
              several third-party tools that each look and behave differently. Every design decision here
              started from one of those problems.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-[19px] font-semibold text-ink">How it is built</h2>
            <p className="text-[14.5px] text-ink-2 leading-relaxed">
              Next.js and PostgreSQL. Money is stored as integer minor units, never a floating-point number.
              The ledger is append-only, so balances are derived from entries rather than held in a column that
              can drift. Verification, funding and every back-office action are gated on the server and written
              to an audit trail inside the same transaction as the change itself.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="text-[19px] font-semibold text-ink">What it does not claim</h2>
            <p className="text-[14.5px] text-ink-2 leading-relaxed">
              {SITE.prototypeNotice} There is no licence, no regulator, no registration number and no real
              money. Every price, balance, strategy and competition on this site is generated. We would rather
              say that here than let a convincing interface imply otherwise.
            </p>
          </div>

          <CtaLink href="/contact" variant="secondary">Get in touch</CtaLink>
        </div>
      </Section>
    </>
  );
}
