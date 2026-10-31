import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/dal";
import { BrandTile } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";
import { AuthPanel, AuthPanelItem } from "@/components/shell/auth-panel";
import { SignInForm } from "./form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default async function SignInPage() {
  // Already signed in? Do not show a login form.
  if (await getSession()) redirect("/app");

  return (
    <main className="min-h-dvh grid lg:grid-cols-2 bg-surface">
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[380px] flex flex-col gap-7">
          <Link href="/" className="flex items-center gap-2.5 w-fit">
            <BrandTile />
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink font-[family-name:var(--font-display)]">
                {BRAND.short}
              </span>
              <span className="text-[10.5px] text-ink-4 tracking-wide">{BRAND.tagline}</span>
            </span>
          </Link>

          <div>
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.025em] text-ink">Sign in</h1>
            <p className="text-[15px] text-ink-3 mt-2">Welcome back. Your session lasts seven days.</p>
          </div>

          <SignInForm />

          <p className="text-[13px] text-ink-3">
            No account?{" "}
            <Link href="/register" className="text-accent hover:underline underline-offset-4">Create one</Link>
          </p>
        </div>
      </div>

      {/* Demo credentials belong on the page in a prototype, not in a README nobody opens. */}
      <AuthPanel title={<>Three accounts to explore</>}>
        <p className="text-[15px] leading-relaxed text-term-ink-2">
          Each is a real user with its own rows, so every gate, scope and permission is exercised for real.
          Signing in as a different one is how you switch between them.
        </p>
        <div className="flex flex-col gap-2.5">
          {[
            ["new@northwind.test", "Unverified — funding is gated"],
            ["verified@northwind.test", "Verified, funded, no positions"],
            ["trader@northwind.test", "Three accounts and live exposure"],
          ].map(([email, what]) => (
            <AuthPanelItem key={email} title={email} body={what} mono />
          ))}
        </div>
        <p className="text-[14px] text-term-ink-2">
          Password for all three:{" "}
          <code className="rounded-[4px] border border-term-line bg-term-panel px-1.5 py-0.5 font-[family-name:var(--font-mono)] text-term-ink">
            demo-portal-2026
          </code>
        </p>
      </AuthPanel>
    </main>
  );
}
