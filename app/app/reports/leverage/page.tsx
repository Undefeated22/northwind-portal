import type { Metadata } from "next";
import { SlidersHorizontal } from "lucide-react";
import { parseQuery } from "@/lib/table/query";
import { leverageColumns } from "@/lib/reports/definitions";
import type { LeverageRow } from "@/lib/reports/definitions";
import { getLeverageRequests } from "@/lib/reports/queries";
import { ReportShell } from "@/components/domain/report-shell";

export const metadata: Metadata = { title: "Leverage requests" };

export default async function Page({ searchParams }: PageProps<"/app/reports/leverage">) {
  const query = parseQuery(await searchParams);
  const result = await getLeverageRequests(query);

  return (
    <ReportShell<LeverageRow>
      title="Leverage requests"
      description="Leverage change applications and their outcomes."
      columns={leverageColumns}
      result={result}
      query={query}
      basePath="/app/reports/leverage"
      exportPath="/api/export/leverage"
      searchPlaceholder="Search applications"
      rowKey={(r) => r.id}
      emptyIcon={SlidersHorizontal}
      emptyTitle="No leverage changes"
      emptyDescription="Requests to change an account's leverage are listed here with their before and after values."
      footnote="Raising leverage increases risk: the same position consumes less margin, so a smaller move against you is enough to trigger a stop-out."
    />
  );
}
