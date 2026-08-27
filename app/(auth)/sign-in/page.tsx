import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/dal";
import { BrandMark } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function SignInPage() {
  // Already signed in? Do not show a login form.
  if (await getSession()) redirect("/app");

  return (
    <main className="min-h-dvh grid lg:grid-cols-2">
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] flex flex-col gap-7">
          <Link href="/" className="flex items-center gap-2.5 w-fit">
            <BrandMark className="size-6 text-accent" />
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink font-[family-name:var(--font-display)]">
                {BRAND.short}
              </span>
              <span className="text-[10.5px] text-ink-4 tracking-wide">{BRAND.tagline}</span>
            </span>
          </Link>

          <div>
            <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-ink">Sign in</h1>
            <p className="text-[13.5px] text-ink-3 mt-1">Welcome back. Your session lasts seven days.</p>
          </div>

          <SignInForm />

          <p className="text-[13px] text-ink-3">
            No account?{" "}
            <Link href="/register" className="text-accent hover:underline underline-offset-4">Create one</Link>
          </p>
        </div>
      </div>

      {/* Demo credentials belong on the page in a prototype, not in a README nobody opens. */}
      <aside className="hidden lg:flex flex-col justify-center gap-5 px-12 bg-sunken border-l border-line">
        <div className="max-w-[420px] flex flex-col gap-4">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-[5px] bg-demo-soft px-2 py-1 text-[11px] font-medium text-demo font-[family-name:var(--font-mono)]">
            Prototype · simulated data
          </span>
          <h2 className="text-[19px] font-semibold text-ink">Three accounts to explore</h2>
          <p className="text-[13.5px] text-ink-2 leading-relaxed">
            Each is a real user with its own rows, so every gate, scope and permission is exercised for real.
            Signing in as a different one is how you switch between them.
          </p>
          <dl className="flex flex-col gap-2.5 mt-1">
            {[
              ["new@northwind.test", "Unverified — funding is gated"],
              ["verified@northwind.test", "Verified, funded, no positions"],
              ["trader@northwind.test", "Three accounts and live exposure"],
            ].map(([email, what]) => (
              <div key={email} className="rounded-[8px] border border-line bg-surface px-3 py-2.5">
                <dt className="text-[12.5px] font-medium text-ink font-[family-name:var(--font-mono)]">{email}</dt>
                <dd className="text-[12px] text-ink-3 mt-0.5">{what}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[12.5px] text-ink-3">
            Password for all three:{" "}
            <code className="font-[family-name:var(--font-mono)] text-ink-2 bg-surface border border-line rounded px-1.5 py-0.5">
              demo-portal-2026
            </code>
          </p>
        </div>
      </aside>
    </main>
  );
}
