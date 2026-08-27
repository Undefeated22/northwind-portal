import type { Metadata } from "next";
import { Receipt } from "lucide-react";
import { parseQuery } from "@/lib/table/query";
import { transactionColumns } from "@/lib/reports/definitions";
import type { TransactionRow } from "@/lib/reports/definitions";
import { getTransactions } from "@/lib/reports/queries";
import { ReportShell } from "@/components/domain/report-shell";

export const metadata: Metadata = { title: "Transactions" };

export default async function Page({ searchParams }: PageProps<"/app/reports/transactions">) {
  const query = parseQuery(await searchParams);
  const result = await getTransactions(query);

  return (
    <ReportShell<TransactionRow>
      title="Transactions"
      description="Every ledger movement across your accounts."
      columns={transactionColumns}
      result={result}
      query={query}
      basePath="/app/reports/transactions"
      exportPath="/api/export/transactions"
      searchPlaceholder="Search by reference"
      rowKey={(r) => r.id}
      emptyIcon={Receipt}
      emptyTitle="No transactions yet"
      emptyDescription="Deposits, withdrawals, transfers and adjustments appear here once your account is funded."
      footnote="An amount is the net of a transaction's ledger legs. A transfer shows as one transaction with two legs that sum to zero."
    />
  );
}
