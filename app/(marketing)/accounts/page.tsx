import type { Metadata } from "next";
import { Check, TriangleAlert } from "lucide-react";
import { Hero, Section, CtaLink, Card } from "@/components/marketing/blocks";

export const metadata: Metadata = {
  title: "Account types",
  description: "Demo and live accounts, what each one gives you, the leverage available and what verification is required.",
  alternates: { canonical: "/accounts" },
};

const STEPS = [
  ["Create an account", "Email, a password and your name. About a minute."],
  ["Verify your identity", "Five steps: personal details, address, an identity document, a financial profile and a suitability check. You can save and come back."],
  ["Fund it", "Deposit in USDT, USDC, BTC or ETH. Funds credit after the network confirms."],
  ["Trade", "Your account appears in the terminal straight away."],
];

export default function AccountsPage() {
  return (
    <>
      <Hero
        eyebrow="Accounts"
        title="Open a demo now, a live account when you're ready"
        lede="A demo funds instantly with simulated capital and behaves identically to a live account. A live account needs verification first — that is a regulatory requirement, not a growth tactic."
        actions={<CtaLink href="/register">Get started</CtaLink>}
      />

      <Section title="Demo and live">
        <div className="grid gap-4 md:grid-cols-2 max-w-[860px]">
          <Card
            title="Demo account"
            body={
              <ul className="flex flex-col gap-1.5">
                {["1,000,000 in simulated funds", "Instant — no verification needed", "Every instrument and tool", "Resets on request"].map((f) => (
                  <li key={f} className="flex items-center gap-2"><Check className="size-4 text-pos shrink-0" aria-hidden />{f}</li>
                ))}
              </ul>
            }
            footer={<CtaLink href="/register" variant="secondary">Open a demo</CtaLink>}
          />
          <Card
            title="Live account"
            body={
              <ul className="flex flex-col gap-1.5">
                {["Real funds and real execution", "Verification required first", "Leverage to 1:200, higher after a suitability check", "Withdraw at any time"].map((f) => (
                  <li key={f} className="flex items-center gap-2"><Check className="size-4 text-pos shrink-0" aria-hidden />{f}</li>
                ))}
              </ul>
            }
            footer={<CtaLink href="/register">Open a live account</CtaLink>}
          />
        </div>
      </Section>

      <Section className="bg-surface border-y border-line" title="What happens, in order">
        <ol className="flex flex-col gap-4 max-w-[70ch]">
          {STEPS.map(([title, body], i) => (
            <li key={title} className="flex gap-4">
              <span className="grid place-items-center size-8 rounded-full bg-accent-soft text-accent text-[13px] font-semibold shrink-0">
                {i + 1}
              </span>
              <div>
                <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
                <p className="text-[13.5px] text-ink-2 leading-relaxed mt-0.5">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Leverage">
        <div className="flex flex-col gap-4 max-w-[76ch]">
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Accounts open at 1:200. Anything above that requires a completed suitability assessment, because
            higher leverage is a risk decision rather than a feature upgrade.
          </p>
          <div className="flex gap-3 rounded-[10px] bg-warn-soft px-4 py-3">
            <TriangleAlert className="size-5 text-warn shrink-0 mt-0.5" aria-hidden />
            <p className="text-[13.5px] text-ink-2 leading-relaxed">
              At 1:200 a move of 0.50% against a fully-margined position wipes out the margin behind it. At
              1:500 that distance is 0.20%. Raising leverage does not increase your expected return — it only
              shortens the distance to a stop-out.
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
