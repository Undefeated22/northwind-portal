import type { Metadata } from "next";
import { Settings } from "lucide-react";
import { PageHeader } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Settings" description="Profile, contact details, preferences and language." />
      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        <EmptyState
          icon={Settings}
          title="Settings arrive in phase 03"
          description="Personal information, address, documents, preferences, language and timezone."
        />
      </div>
    </div>
  );
}
