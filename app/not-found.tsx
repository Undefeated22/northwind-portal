import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BrandTile } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";

/**
 * Every unmatched URL, and every `notFound()` — including a foreign account id
 * and /admin for a non-staff visitor. It therefore says nothing about WHY the
 * page is missing: "not yours" or "staff only" would be the existence oracle
 * those 404s are there to avoid.
 */
export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default function NotFound() {
  return (
    <main className="min-h-dvh bg-canvas flex flex-col">
      <header className="mx-auto w-full max-w-[1240px] px-5 sm:px-8 h-16 flex items-center">
        <Link href="/" className="flex items-center gap-2.5">
          <BrandTile />
          <span className="text-[16px] font-semibold tracking-[-0.015em] text-ink font-[family-name:var(--font-display)]">
            {BRAND.short}
          </span>
        </Link>
      </header>

      <div className="flex-1 flex items-center">
        <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8 py-16 flex flex-col gap-5">
          <p className="label !text-accent">Error 404</p>
          <h1 className="display text-[clamp(30px,4.4vw,48px)] text-ink max-w-[18ch]">
            This page isn&apos;t on the platform
          </h1>
          <p className="text-[16px] text-ink-2 leading-relaxed max-w-[52ch]">
            The address may be mistyped, or the page may have moved. Nothing has happened to your accounts.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/"
              className="group inline-flex items-center gap-2 h-11 px-5 rounded-control bg-accent text-accent-fg text-[14.5px] font-medium shadow-e1 hover:brightness-110 transition-[filter]"
            >
              Back to the homepage
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
            <Link
              href="/app"
              className="inline-flex items-center h-11 px-5 rounded-control border border-line-2 bg-surface text-ink text-[14.5px] font-medium hover:bg-sunken transition-colors"
            >
              Go to the portal
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
