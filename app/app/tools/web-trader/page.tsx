import type { Metadata } from "next";
import { ProviderFrame } from "@/components/domain/provider-frame";
import { WebTraderTool } from "@/components/domain/tools/web-trader";

export const metadata: Metadata = { title: "Web Trader" };

export default function Page() {
  return (
    <ProviderFrame
      integrationKey="web-trader"
      title="Web Trader"
      description="Market watch, chart and order entry, running against the simulated broker."
    >
      <WebTraderTool />
    </ProviderFrame>
  );
}
