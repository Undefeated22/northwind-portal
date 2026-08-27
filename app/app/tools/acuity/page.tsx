import type { Metadata } from "next";
import { ProviderFrame } from "@/components/domain/provider-frame";
import { AcuityTool } from "@/components/domain/tools/research";

export const metadata: Metadata = { title: "Acuity" };

export default function Page() {
  return (
    <ProviderFrame
      integrationKey="acuity"
      title="Acuity"
      description="Analysis, news and the economic calendar in one workspace."
    >
      <AcuityTool />
    </ProviderFrame>
  );
}
