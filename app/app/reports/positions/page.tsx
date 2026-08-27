import type { Metadata } from "next";
import { Layers } from "lucide-react";
import { parseQuery } from "@/lib/table/query";
import { positionColumns } from "@/lib/reports/definitions";
import type { PositionRow } from "@/lib/reports/definitions";
import { getPositions } from "@/lib/reports/queries";
import { ReportShell } from "@/components/domain/report-shell";

export const metadata: Metadata = { title: "Positions" };

export default async function Page({ searchParams }: PageProps<"/app/reports/positions">) {
  const query = parseQuery(await searchParams);
  const result = await getPositions(query);

  return (
    <ReportShell<PositionRow>
      title="Positions"
      description="Live exposure, margin and floating P&L."
      columns={positionColumns}
      result={result}
      query={query}
      basePath="/app/reports/positions"
      exportPath="/api/export/positions"
      searchPlaceholder="Search by symbol"
      rowKey={(r) => r.id}
      emptyIcon={Layers}
      emptyTitle="No open positions"
      emptyDescription="A position is risk you currently hold. Instructions you have placed live under Orders."
      footnote="Open positions only. A closed position is history and appears under Orders."
    />
  );
}
