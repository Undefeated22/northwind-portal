import type { Metadata } from "next";
import Link from "next/link";
import { SITE, NAV, FOOTER } from "@/config/site";
import { BRAND } from "@/config/brand";
import { BrandMark } from "@/components/shell/brand-mark";
import { MarketingNav } from "@/components/marketing/marketing-nav";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} — ${SITE.tagline}`, template: `%s · ${SITE.name}` },
  description: SITE.description,
  openGraph: {
    type: "website",
    siteName: SITE.name,
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.description,
    url: SITE.url,
  },
  twitter: { card: "summary_large_image", title: SITE.name, description: SITE.description },
  // The public site IS indexed; the portal and back office are not.
  robots: { index: true, follow: true },
};

export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh flex flex-col bg-canvas">
      {/* Said once, at the top, on every page — not buried in a footer nobody reads. */}
      <p className="bg-demo-soft text-demo text-center text-[12px] px-4 py-1.5 font-[family-name:var(--font-mono)]">
        Design prototype · not a live brokerage · holds no client funds
      </p>

      <header className="sticky top-0 z-40 border-b border-line bg-canvas/85 backdrop-blur-md">
        <div className="mx-auto max-w-[1200px] px-5 h-16 flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <BrandMark className="size-[26px] text-accent" />
            <span className="text-[16px] font-semibold tracking-[-0.015em] text-ink font-[family-name:var(--font-display)]">
              {BRAND.short}
            </span>
          </Link>
          <MarketingNav items={NAV} />
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/sign-in"
              className="hidden sm:inline-flex items-center h-9 px-3.5 rounded-[6px] text-[13.5px] text-ink-2 hover:text-ink hover:bg-sunken transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center h-9 px-4 rounded-[6px] bg-accent text-accent-fg text-[13.5px] font-medium hover:brightness-110 transition-[filter] shadow-e1"
            >
              Open an account
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-[1200px] px-5 py-12 grid gap-10 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          <div className="flex flex-col gap-3">
            <Link href="/" className="flex items-center gap-2.5 w-fit">
              <BrandMark className="size-6 text-accent" />
              <span className="text-[15px] font-semibold text-ink font-[family-name:var(--font-display)]">
                {BRAND.short}
              </span>
            </Link>
            <p className="text-[13px] text-ink-3 leading-relaxed max-w-[34ch]">{SITE.description}</p>
          </div>

          {FOOTER.map((col) => (
            <nav key={col.heading} aria-label={col.heading} className="flex flex-col gap-2.5">
              <h2 className="label">{col.heading}</h2>
              {col.links.map((l) => (
                <Link key={l.href} href={l.href} className="text-[13px] text-ink-2 hover:text-accent transition-colors w-fit">
                  {l.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>

        {/* The risk warning is part of the page, not a dismissible strip. */}
        <div className="border-t border-line">
          <div className="mx-auto max-w-[1200px] px-5 py-6 flex flex-col gap-3">
            <p className="text-[12px] text-ink-3 leading-relaxed max-w-[92ch]">
              <strong className="text-ink-2">Risk warning.</strong> {SITE.riskWarning}
            </p>
            <p className="text-[12px] text-ink-3 leading-relaxed max-w-[92ch]">
              <strong className="text-ink-2">About this site.</strong> {SITE.prototypeNotice} Every figure,
              instrument and account shown is simulated.
            </p>
            <p className="text-[11.5px] text-ink-4 pt-1">
              © {new Date().getFullYear()} {BRAND.name}. Placeholder brand, used for demonstration.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
