import type { LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/ui/page";
import { TabNav } from "@/components/ui/tab-nav";
import { TableToolbar } from "@/components/data/table-toolbar";
import { DataTable } from "@/components/data/data-table";
import { toColumnMeta } from "@/lib/table/types";
import type { ColumnDef, TableQuery, TableResult } from "@/lib/table/types";

const TABS = [
  { label: "Transactions", href: "/app/reports/transactions" },
  { label: "Orders", href: "/app/reports/orders" },
  { label: "Positions", href: "/app/reports/positions" },
  { label: "Leverage", href: "/app/reports/leverage" },
];

/**
 * The whole of a report page. A new report is a column list plus a query
 * function — no bespoke table, toolbar, pager, exporter or empty state.
 */
export function ReportShell<Row>({
  title, description, columns, result, query, basePath, exportPath,
  searchPlaceholder, rowKey, emptyIcon, emptyTitle, emptyDescription, footnote,
}: {
  title: string;
  description: string;
  columns: ColumnDef<Row>[];
  result: TableResult<Row>;
  query: TableQuery;
  basePath: string;
  exportPath: string;
  searchPlaceholder: string;
  rowKey: (row: Row) => string;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyDescription: string;
  footnote?: string;
}) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={title} description={description}>
        <TabNav items={TABS} />
      </PageHeader>

      <TableToolbar
        columns={toColumnMeta(columns)}
        query={query}
        basePath={basePath}
        exportPath={exportPath}
        searchPlaceholder={searchPlaceholder}
        total={result.total}
      />

      <DataTable
        columns={columns}
        result={result}
        query={query}
        basePath={basePath}
        rowKey={rowKey}
        emptyIcon={emptyIcon}
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      />

      {footnote && <p className="text-[12px] text-ink-3 max-w-[80ch]">{footnote}</p>}
    </div>
  );
}
