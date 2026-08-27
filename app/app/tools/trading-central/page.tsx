import type { Metadata } from "next";
import { ProviderFrame } from "@/components/domain/provider-frame";
import { TradingCentralTool } from "@/components/domain/tools/research";

export const metadata: Metadata = { title: "Trading Central" };

export default function Page() {
  return (
    <ProviderFrame
      integrationKey="trading-central"
      title="Trading Central"
      description="Analyst views and market commentary. Information, not advice."
    >
      <TradingCentralTool />
    </ProviderFrame>
  );
}
