import { notFound } from "next/navigation";
import { ArrowLeft, ArrowDownToLine, ArrowLeftRight, CandlestickChart, SlidersHorizontal } from "lucide-react";
import { getPortfolio } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/page";
import { StatTile } from "@/components/data/figures";
import { LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { formatAmount } from "@/lib/format";

const m = (minor: bigint, scale = 2) => formatAmount({ minor, currency: "USD", scale });
const major = (minor: bigint, scale = 2) => Number(minor) / 10 ** scale;

export async function AccountDetail({ id }: { id: string }) {
  // Scoped by owner inside getPortfolio, so an id from the URL cannot reach
  // another user's account — it simply is not in the list.
  const { accounts } = await getPortfolio();
  const account = accounts.find((a) => a.id === id);
  if (!account) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <LinkButton href="/app/accounts" variant="quiet" size="sm" className="-ml-2 mb-2">
          <ArrowLeft aria-hidden /> All accounts
        </LinkButton>
        <PageHeader
          title={account.nickname}
          description={`#${account.number} · ${account.kind} · ${account.platform} · 1:${account.leverage} · ${account.currency}`}
          actions={
            <>
              <LinkButton href="/app/funding/deposit" variant="secondary" size="md"><ArrowDownToLine aria-hidden /> Deposit</LinkButton>
              <LinkButton href="/app/funding/transfer" variant="secondary" size="md"><ArrowLeftRight aria-hidden /> Transfer</LinkButton>
              <LinkButton href="/app/tools/web-trader" variant="primary" size="md"><CandlestickChart aria-hidden /> Trade</LinkButton>
            </>
          }
        />
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <StatTile label="Equity" value={m(account.equityMinor, account.scale)} unit={account.currency}
                  delta={major(account.floatingMinor, account.scale)} deltaKind="money" caption="floating" emphasis />
        <StatTile label="Balance" value={m(account.balanceMinor, account.scale)} unit={account.currency} caption="settled" />
        <StatTile label="Free margin" value={m(account.freeMarginMinor, account.scale)} unit={account.currency} />
        <StatTile label="Used margin" value={m(account.usedMarginMinor, account.scale)} unit={account.currency} />
        <StatTile label="Open positions" value={String(account.openPositions)} caption={`1:${account.leverage} leverage`} />
      </div>

      <div className="bg-surface border border-line rounded-[10px] shadow-e1">
        <EmptyState
          icon={SlidersHorizontal}
          title="Positions, orders and statements arrive in phase 04"
          description="This account's open positions, order history, leverage requests and downloadable statements will live here."
        />
      </div>
    </div>
  );
}
