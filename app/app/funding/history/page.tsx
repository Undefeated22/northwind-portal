import type { Metadata } from "next";
import { History } from "lucide-react";
import { parseQuery } from "@/lib/table/query";
import { transactionColumns, type TransactionRow } from "@/lib/reports/definitions";
import { getTransactions } from "@/lib/reports/queries";
import { TableToolbar } from "@/components/data/table-toolbar";
import { DataTable } from "@/components/data/data-table";
import { toColumnMeta } from "@/lib/table/types";

export const metadata: Metadata = { title: "Funding history" };

export default async function HistoryPage({ searchParams }: PageProps<"/app/funding/history">) {
  const sp = await searchParams;
  // Funding history is the transaction report narrowed to money movements. Same
  // table, same export, same URL contract — no second implementation.
  const query = parseQuery({ ...sp, kind: (sp.kind as string) ?? "DEPOSIT,WITHDRAWAL,INTERNAL_TRANSFER" });
  const result = await getTransactions(query);

  return (
    <div className="flex flex-col gap-4">
      <TableToolbar
        columns={toColumnMeta(transactionColumns)}
        query={query}
        basePath="/app/funding/history"
        exportPath="/api/export/transactions"
        searchPlaceholder="Search by reference"
        total={result.total}
      />
      <DataTable<TransactionRow>
        columns={transactionColumns}
        result={result}
        query={query}
        basePath="/app/funding/history"
        rowKey={(r) => r.id}
        emptyIcon={History}
        emptyTitle="No funding activity yet"
        emptyDescription="Deposits, withdrawals and internal transfers appear here with their status and network details."
      />
    </div>
  );
}
