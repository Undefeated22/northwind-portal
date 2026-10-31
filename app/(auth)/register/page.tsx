import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/dal";
import { BrandTile } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";
import { AuthPanel, AuthPanelItem } from "@/components/shell/auth-panel";
import { RegisterForm } from "./form";

export const metadata: Metadata = { title: "Create an account", robots: { index: false, follow: false } };

export default async function RegisterPage() {
  if (await getSession()) redirect("/app");

  return (
    <main className="min-h-dvh grid lg:grid-cols-2 bg-surface">
      <div className="flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-[400px] flex flex-col gap-7">
        <Link href="/" className="flex items-center gap-2.5 w-fit">
          <BrandTile />
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink font-[family-name:var(--font-display)]">
            {BRAND.short}
          </span>
        </Link>

        <div>
          <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.025em] text-ink">Create an account</h1>
          <p className="text-[15px] text-ink-3 mt-2">
            You will verify your identity next. It takes about five minutes.
          </p>
        </div>

        <RegisterForm />

        <p className="text-[13px] text-ink-3">
          Already registered?{" "}
          <Link href="/sign-in" className="text-accent hover:underline underline-offset-4">Sign in</Link>
        </p>
      </div>
      </div>

      <AuthPanel title={<>Open an account in minutes</>}>
        <p className="text-[15px] leading-relaxed text-term-ink-2">
          Register, verify your identity, then trade from a demo account funded with virtual capital — nothing is at
          risk while you decide whether the platform suits you.
        </p>
        <div className="flex flex-col gap-2.5">
          <AuthPanelItem title="Costs stated before you commit" body="Spread, commission, swap and network fee on the same screen as the decision." />
          <AuthPanelItem title="Risk shown beside return" body="Every strategy shows its worst drawdown as prominently as its return." />
          <AuthPanelItem title="Your credentials stay yours" body="Connecting a tool never asks for your trading password." />
        </div>
      </AuthPanel>
    </main>
  );
}
