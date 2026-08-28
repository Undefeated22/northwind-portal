import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Section, Container } from "@/components/marketing/blocks";
import { LEGAL_DOCS, type LegalSlug } from "@/lib/legal";

export function generateStaticParams() {
  return Object.keys(LEGAL_DOCS).map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[doc]">): Promise<Metadata> {
  const { doc } = await params;
  const found = LEGAL_DOCS[doc as LegalSlug];
  if (!found) return {};
  return { title: found.title, description: found.summary, alternates: { canonical: `/legal/${doc}` } };
}

export default async function LegalDocPage({ params }: PageProps<"/legal/[doc]">) {
  const { doc } = await params;
  const found = LEGAL_DOCS[doc as LegalSlug];
  if (!found) notFound();

  return (
    <Section>
      <Container className="!px-0 max-w-[72ch]">
        <Link href="/legal" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink mb-6">
          <ArrowLeft className="size-3.5" aria-hidden /> All documents
        </Link>

        <h1 className="text-[clamp(26px,4vw,38px)] font-semibold tracking-[-0.025em] text-ink leading-tight">
          {found.title}
        </h1>
        <p className="text-[15px] text-ink-2 mt-2">{found.summary}</p>
        <p className="text-[12.5px] text-ink-4 mt-3 font-[family-name:var(--font-mono)]">
          Version {found.version} · effective {found.effective}
        </p>

        <div className="mt-8 flex flex-col gap-7">
          {found.sections.map((s) => (
            <section key={s.heading} className="flex flex-col gap-2.5">
              <h2 className="text-[17px] font-semibold text-ink">{s.heading}</h2>
              {s.paragraphs.map((p, i) => (
                <p key={i} className="text-[14.5px] text-ink-2 leading-relaxed">{p}</p>
              ))}
            </section>
          ))}
        </div>
      </Container>
    </Section>
  );
}
