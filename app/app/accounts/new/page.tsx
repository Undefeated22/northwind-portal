import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/page";
import { OpenAccountForm } from "@/components/domain/open-account-form";

export const metadata: Metadata = { title: "Open an account" };

export default async function NewAccountPage({ searchParams }: PageProps<"/app/accounts/new">) {
  const [user, sp] = await Promise.all([requireUser(), searchParams]);
  const wantsDemo = (Array.isArray(sp.type) ? sp.type[0] : sp.type) === "demo";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Open an account"
        description="Choose the type, currency and leverage. You can open more accounts at any time."
      />
      <OpenAccountForm verified={user.kycStatus === "approved"} defaultDemo={wantsDemo} />
    </div>
  );
}
