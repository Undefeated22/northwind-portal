import type { Metadata } from "next";
import { AccountDetail } from "@/components/domain/account-detail";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ params }: PageProps<"/app/accounts/[id]">) {
  const { id } = await params;
  return <AccountDetail id={id} />;
}
