import type { Metadata } from "next";
import Link from "next/link";
import { SITE, NAV, FOOTER } from "@/config/site";
import { BRAND } from "@/config/brand";
import { BrandTile } from "@/components/shell/brand-mark";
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
  // The public site IS indexed; the portal and back office are not. A hosted
  // demo sets NOINDEX=1 (see app/robots.ts) and this must not override it.
  robots: process.env.NOINDEX === "1" ? { index: false, follow: false } : { index: true, follow: true },
};

export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh flex flex-col bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 h-16 flex items-center gap-3 sm:gap-8">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <BrandTile />
            <span className="text-[16px] font-semibold tracking-[-0.015em] text-ink font-[family-name:var(--font-display)]">
              {BRAND.short}
            </span>
          </Link>
          <MarketingNav items={NAV} />
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/sign-in"
              className="hidden sm:inline-flex items-center whitespace-nowrap h-9 px-3.5 rounded-control text-[13.5px] text-ink-2 hover:text-ink hover:bg-sunken transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center whitespace-nowrap h-9 px-4 rounded-control bg-accent text-accent-fg text-[13.5px] font-medium hover:brightness-110 transition-[filter] shadow-e1"
            >
              Open an account
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto max-w-[1240px] px-5 sm:px-8 py-14 grid gap-10 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
          <div className="flex flex-col gap-3">
            <Link href="/" className="flex items-center gap-2.5 w-fit">
              <BrandTile size="sm" />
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
          <div className="mx-auto max-w-[1240px] px-5 sm:px-8 py-6 flex flex-col gap-3">
            <p className="text-[12px] text-ink-3 leading-relaxed max-w-[92ch]">
              <strong className="text-ink-2">Risk warning.</strong> {SITE.riskWarning}
            </p>
            <p className="text-[12px] text-ink-3 leading-relaxed max-w-[92ch]">
              <strong className="text-ink-2">Important information.</strong> {SITE.disclosure}
            </p>
            <p className="text-[11.5px] text-ink-4 pt-1">
              © {new Date().getFullYear()} {BRAND.name}.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
