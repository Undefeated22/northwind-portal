import type { Metadata } from "next";
import Link from "next/link";
import { FileText, ArrowRight } from "lucide-react";
import { Hero, Section } from "@/components/marketing/blocks";
import { LEGAL_DOCS } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Legal",
  description: "Risk disclosure, terms of service and privacy notice.",
  alternates: { canonical: "/legal" },
};

export default function LegalIndexPage() {
  return (
    <>
      <Hero eyebrow="Legal" title="Documents" lede="Written to be read, not to be scrolled past." />
      <Section>
        <ul className="flex flex-col gap-2 max-w-[70ch]">
          {Object.entries(LEGAL_DOCS).map(([slug, doc]) => (
            <li key={slug}>
              <Link
                href={`/legal/${slug}`}
                className="flex items-center gap-3 rounded-[10px] border border-line bg-surface px-4 py-3.5 shadow-e1 hover:border-line-2 transition-colors"
              >
                <FileText className="size-4 text-ink-3 shrink-0" aria-hidden />
                <span className="flex-1">
                  <span className="block text-[14.5px] font-medium text-ink">{doc.title}</span>
                  <span className="block text-[12.5px] text-ink-3 mt-0.5">{doc.summary}</span>
                </span>
                <ArrowRight className="size-4 text-ink-4 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
