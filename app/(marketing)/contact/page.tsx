import type { Metadata } from "next";
import { Mail, MessageSquare, BookOpen } from "lucide-react";
import { Hero, Section, Card } from "@/components/marketing/blocks";
import { BRAND } from "@/config/brand";

export const metadata: Metadata = {
  title: "Contact",
  description: "How to reach support, and what to expect when you do.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <>
      <Hero
        eyebrow="Contact"
        title="Talk to a person"
        lede="Support is staffed by people who can see your account and act on it, not a queue that reads from a script."
      />

      <Section>
        <div className="grid gap-4 sm:grid-cols-3 max-w-[900px]">
          <Card
            title={<span className="flex items-center gap-2"><MessageSquare className="size-4 text-ink-3" aria-hidden /> Live chat</span>}
            body="Available from inside your account. Typically answered within a few minutes during market hours."
          />
          <Card
            title={<span className="flex items-center gap-2"><Mail className="size-4 text-ink-3" aria-hidden /> Email</span>}
            body={<>Write to <span className="font-[family-name:var(--font-mono)] text-ink">{BRAND.supportEmail}</span>. Tickets are tracked with their full history.</>}
          />
          <Card
            title={<span className="flex items-center gap-2"><BookOpen className="size-4 text-ink-3" aria-hidden /> Help centre</span>}
            body="Guides covering funding, verification and the platforms, searchable from your account."
          />
        </div>

        <div className="rounded-[10px] border border-line bg-sunken/50 p-5 max-w-[70ch]">
          <h2 className="text-[15px] font-semibold text-ink">This is a prototype</h2>
          <p className="text-[13.5px] text-ink-2 leading-relaxed mt-1.5">
            The address above is not monitored and no support team exists. A contact form here would collect
            personal details with nowhere to send them, so there deliberately isn&apos;t one.
          </p>
        </div>
      </Section>
    </>
  );
}
