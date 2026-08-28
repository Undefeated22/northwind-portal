import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { Hero, Section, CtaLink, Card } from "@/components/marketing/blocks";
import { ASSETS, formatRail } from "@/lib/demo/funding";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Spreads, commission, swap and funding fees in one table. Every cost you will pay, stated before you open an account.",
  alternates: { canonical: "/pricing" },
};

const ACCOUNTS = [
  {
    name: "Standard",
    spread: "From 1.2 pips",
    commission: "None",
    minDeposit: "50 USD",
    best: "Simpler to reason about — one number to watch.",
    rows: [true, false, true, true, false],
  },
  {
    name: "Raw ECN",
    spread: "From 0.0 pips",
    commission: "3.50 USD per lot, per side",
    minDeposit: "500 USD",
    best: "Cheaper per lot whenever the raw spread is under 0.5 pips.",
    rows: [true, true, true, true, true],
    featured: true,
  },
];

const FEATURES = [
  "Full instrument catalogue",
  "Raw interbank pricing",
  "Research, news and calendar included",
  "Copy trading marketplace",
  "Priority support queue",
];

export default function PricingPage() {
  return (
    <>
      <Hero
        eyebrow="Pricing"
        title="Every cost, on one page"
        lede="Spread, commission, overnight swap and the fee to move money in or out. Nothing here is discovered later on a statement."
        actions={<CtaLink href="/register">Open an account</CtaLink>}
      />

      <Section title="Account pricing">
        <div className="grid gap-4 md:grid-cols-2 max-w-[860px]">
          {ACCOUNTS.map((a) => (
            <article
              key={a.name}
              className={cn(
                "flex flex-col gap-4 rounded-[10px] border bg-surface p-6 shadow-e1",
                a.featured ? "border-accent-line ring-1 ring-accent/20" : "border-line",
              )}
            >
              <div>
                <h3 className="text-[19px] font-semibold text-ink">{a.name}</h3>
                <p className="text-[13px] text-ink-3 mt-1">{a.best}</p>
              </div>
              <dl className="flex flex-col gap-2 text-[13.5px]">
                {[["Spread", a.spread], ["Commission", a.commission], ["Minimum deposit", a.minDeposit]].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3 border-b border-line pb-2">
                    <dt className="text-ink-3">{k}</dt>
                    <dd className="text-ink font-medium text-right">{v}</dd>
                  </div>
                ))}
              </dl>
              <ul className="flex flex-col gap-1.5">
                {FEATURES.map((f, i) => (
                  <li key={f} className="flex items-center gap-2 text-[13px]">
                    {a.rows[i]
                      ? <Check className="size-4 text-pos shrink-0" aria-hidden />
                      : <Minus className="size-4 text-ink-4 shrink-0" aria-hidden />}
                    <span className={a.rows[i] ? "text-ink-2" : "text-ink-4"}>{f}</span>
                  </li>
                ))}
              </ul>
              <CtaLink href="/register" variant={a.featured ? "primary" : "secondary"}>Choose {a.name}</CtaLink>
            </article>
          ))}
        </div>

        {/* The honest comparison, rather than steering everyone to the pricier tier. */}
        <div className="rounded-[10px] border border-line bg-sunken/50 p-5 max-w-[860px]">
          <h3 className="text-[15px] font-semibold text-ink">Which is actually cheaper?</h3>
          <p className="text-[13.5px] text-ink-2 leading-relaxed mt-1.5">
            Both costs scale with size, so there is no threshold where one overtakes the other. On a standard
            lot of a major pair, one pip is 10 USD. Standard charges 1.2 pips, or <strong>12.00 USD</strong> a
            lot round turn. Raw ECN charges 3.50 USD per lot per side — <strong>7.00 USD</strong> — plus
            whatever the raw spread is. Raw is therefore cheaper while that spread stays under 0.5 pips, and
            it is cheaper by the same proportion whether you trade 0.1 lots or 50.
          </p>
          <p className="text-[13.5px] text-ink-2 leading-relaxed mt-2.5">
            The real difference is the entry price: Raw ECN asks for 500 USD to open, Standard 50. If you are
            starting small, that is the constraint that decides it — not the spread. We would rather set this
            out here than have you work it out from a statement in three months.
          </p>
        </div>
      </Section>

      <Section className="bg-surface border-y border-line" title="Funding fees" lede="Crypto rails only. The network fee is the network's, not ours.">
        <div className="rounded-[10px] border border-line bg-canvas overflow-hidden max-w-[860px]">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[560px]">
              <thead>
                <tr className="bg-sunken border-b border-line">
                  <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Asset</th>
                  <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Network</th>
                  <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Network fee</th>
                  <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Minimum</th>
                  <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Arrives</th>
                </tr>
              </thead>
              <tbody>
                {ASSETS.flatMap((a) =>
                  a.networks.map((n) => (
                    <tr key={`${a.id}-${n.id}`} className="border-b border-line last:border-0">
                      <td className="px-4 py-2.5 font-medium text-ink">{a.id}</td>
                      <td className="px-4 py-2.5 text-ink-2">{n.label}</td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {formatRail(n.feeFlatMinor, a)} {a.id}
                      </td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {formatRail(n.minDepositMinor, a)} {a.id}
                      </td>
                      <td className="px-4 py-2.5 text-ink-3">{n.arrival}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </div>
        <p className="text-[13px] text-ink-3 max-w-[70ch]">
          We charge nothing to deposit or withdraw. The figures above are the blockchain network&apos;s own fee,
          passed through at cost.
        </p>
      </Section>

      <Section title="Other charges">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card title="Overnight swap" body="Charged or paid on positions held past 22:00 UTC, at the rate on each instrument's contract specification. Triple swap on Wednesdays." />
          <Card title="Inactivity" body="No inactivity fee. An account that sits idle costs you nothing." />
          <Card title="Currency conversion" body="Applied at the prevailing rate when a trade settles in a currency other than your account's base. Shown before you confirm." />
        </div>
      </Section>
    </>
  );
}
