import type { Metadata } from "next";
import { ProviderFrame } from "@/components/domain/provider-frame";
import { HubxTool } from "@/components/domain/tools/hubx";

export const metadata: Metadata = { title: "HUBx" };

export default function Page() {
  return (
    <ProviderFrame
      integrationKey="hubx"
      title="HUBx"
      description="Connect a trading workspace without handing over a password."
    >
      <HubxTool />
    </ProviderFrame>
  );
}
