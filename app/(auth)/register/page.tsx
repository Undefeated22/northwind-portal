import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/dal";
import { BrandMark } from "@/components/shell/brand-mark";
import { BRAND } from "@/config/brand";
import { RegisterForm } from "./form";

export const metadata: Metadata = { title: "Create an account", robots: { index: false, follow: false } };

export default async function RegisterPage() {
  if (await getSession()) redirect("/app");

  return (
    <main className="min-h-dvh flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-[400px] flex flex-col gap-7">
        <Link href="/" className="flex items-center gap-2.5 w-fit">
          <BrandMark className="size-6 text-accent" />
          <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink font-[family-name:var(--font-display)]">
            {BRAND.short}
          </span>
        </Link>

        <div>
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-ink">Create an account</h1>
          <p className="text-[13.5px] text-ink-3 mt-1">
            You will verify your identity next. It takes about five minutes.
          </p>
        </div>

        <RegisterForm />

        <p className="text-[13px] text-ink-3">
          Already registered?{" "}
          <Link href="/sign-in" className="text-accent hover:underline underline-offset-4">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
