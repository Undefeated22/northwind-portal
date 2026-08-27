import type { Metadata } from "next";
import { Dashboard } from "@/components/domain/dashboard";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return <Dashboard />;
}
