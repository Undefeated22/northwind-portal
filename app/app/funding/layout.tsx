import { TabNav } from "@/components/ui/tab-nav";
import { PageHeader } from "@/components/ui/page";

const TABS = [
  { label: "Deposit", href: "/app/funding/deposit" },
  { label: "Withdraw", href: "/app/funding/withdraw" },
  { label: "Transfer", href: "/app/funding/transfer" },
  { label: "History", href: "/app/funding/history" },
];

export default function FundingLayout({ children }: LayoutProps<"/app/funding">) {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Funding"
        description="Move money in, out and between your trading accounts."
      >
        <TabNav items={TABS} />
      </PageHeader>
      {children}
    </div>
  );
}
