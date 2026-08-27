import type { Metadata } from "next";
import { ListOrdered } from "lucide-react";
import { parseQuery } from "@/lib/table/query";
import { orderColumns } from "@/lib/reports/definitions";
import type { OrderRow } from "@/lib/reports/definitions";
import { getOrders } from "@/lib/reports/queries";
import { ReportShell } from "@/components/domain/report-shell";

export const metadata: Metadata = { title: "Orders" };

export default async function Page({ searchParams }: PageProps<"/app/reports/orders">) {
  const query = parseQuery(await searchParams);
  const result = await getOrders(query);

  return (
    <ReportShell<OrderRow>
      title="Orders"
      description="Every instruction you have placed, working or historical."
      columns={orderColumns}
      result={result}
      query={query}
      basePath="/app/reports/orders"
      exportPath="/api/export/orders"
      searchPlaceholder="Search by symbol"
      rowKey={(r) => r.id}
      emptyIcon={ListOrdered}
      emptyTitle="No orders yet"
      emptyDescription="Orders appear here as soon as you place your first trade."
      footnote="An order is an instruction. What you currently hold is under Positions."
    />
  );
}
