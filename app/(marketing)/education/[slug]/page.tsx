import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Lightbulb } from "lucide-react";
import { Section, Container } from "@/components/marketing/blocks";
import { ARTICLES, articleBySlug } from "@/lib/education";

export function generateStaticParams() {
  return ARTICLES.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: PageProps<"/education/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = articleBySlug(slug);
  if (!found) return {};
  return {
    title: found.title,
    description: found.summary,
    alternates: { canonical: `/education/${slug}` },
  };
}

export default async function ArticlePage({ params }: PageProps<"/education/[slug]"> ) {
  const { slug } = await params;
  const article = articleBySlug(slug);
  if (!article) notFound();

  return (
    <Section>
      <Container className="!px-0 max-w-[72ch]">
        <Link href="/education" className="inline-flex items-center gap-1.5 text-[13px] text-ink-3 hover:text-ink mb-6">
          <ArrowLeft className="size-3.5" aria-hidden /> All guides
        </Link>

        <h1 className="text-[clamp(26px,4vw,38px)] font-semibold tracking-[-0.025em] text-ink leading-tight">
          {article.title}
        </h1>
        <p className="text-[15px] text-ink-2 mt-2">{article.summary}</p>
        <p className="text-[12.5px] text-ink-4 mt-3 font-[family-name:var(--font-mono)]">
          {article.minutes} minute read
        </p>

        <div className="mt-8 flex flex-col gap-7">
          {article.sections.map((s) => (
            <section key={s.heading} className="flex flex-col gap-2.5">
              <h2 className="text-[17px] font-semibold text-ink">{s.heading}</h2>
              {s.paragraphs.map((p, i) => (
                <p key={i} className="text-[14.5px] text-ink-2 leading-relaxed">{p}</p>
              ))}
            </section>
          ))}
        </div>

        <aside className="mt-9 flex gap-3 rounded-[10px] border border-accent-line bg-accent-soft p-5">
          <Lightbulb className="size-5 text-accent shrink-0 mt-0.5" aria-hidden />
          <div>
            <h2 className="text-[13px] font-semibold text-accent uppercase tracking-[0.06em]">Worth remembering</h2>
            <p className="text-[14.5px] text-ink-2 leading-relaxed mt-1.5">{article.takeaway}</p>
          </div>
        </aside>

        {/* Every article ends pointing at the risk disclosure, not at a signup. */}
        <div className="mt-8 pt-6 border-t border-line flex flex-wrap gap-x-6 gap-y-2">
          {ARTICLES.filter((a) => a.slug !== article.slug).map((a) => (
            <Link key={a.slug} href={`/education/${a.slug}`} className="text-[13.5px] text-accent hover:underline underline-offset-4">
              {a.title}
            </Link>
          ))}
        </div>
        <p className="text-[13px] text-ink-3 mt-5">
          These explain mechanics, not opportunities. Nothing here is advice, and none of it makes trading
          suitable for everyone —{" "}
          <Link href="/legal/risk-disclosure" className="text-accent hover:underline underline-offset-4">
            read the risk disclosure
          </Link>.
        </p>
      </Container>
    </Section>
  );
}
