import type { Metadata } from "next";
import { AppShell } from "@/components/shell/app-shell";
import { requireUser, getKycCase } from "@/lib/auth/dal";

/** The portal is never indexed — only the marketing site is. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PortalLayout({ children }: LayoutProps<"/app">) {
  // The real gate. proxy.ts only checks that a cookie exists; this validates the
  // session against the database and redirects if it does not hold up.
  const [user, kyc] = await Promise.all([requireUser(), getKycCase()]);
  return (
    <AppShell user={user} kyc={kyc && { done: kyc.done, total: kyc.total, next: kyc.next }}>
      {children}
    </AppShell>
  );
}
