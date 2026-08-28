import type { Metadata } from "next";
import { requireStaff } from "@/lib/admin/dal";
import { AdminShell } from "@/components/admin/admin-shell";

export const metadata: Metadata = {
  title: { default: "Back office", template: "%s · Back office" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // A client who guesses the URL gets 404, not a login prompt — the back office
  // does not confirm its own existence.
  const staff = await requireStaff();
  return <AdminShell staff={staff}>{children}</AdminShell>;
}
