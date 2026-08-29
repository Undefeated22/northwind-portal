import { Briefcase, PlusCircle } from "lucide-react";
import { getPortfolio } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/page";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { StatTile } from "@/components/data/figures";
import { Badge } from "@/components/ui/badge";
import { AccountCard } from "./account-card";
import { formatAmount } from "@/lib/format";

const m = (minor: bigint) => formatAmount({ minor, currency: "USD", scale: 2 });
const major = (minor: bigint) => Number(minor) / 100;

export async function AccountsList() {
  const { accounts, totals } = await getPortfolio();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trading accounts"
        description="Every live and demo account under your profile."
        actions={
          <LinkButton href="/app/accounts/new" variant="primary" size="md">
            <PlusCircle aria-hidden /> Open account
          </LinkButton>
        }
      />

      {accounts.length ? (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <StatTile label="Total equity" value={m(totals.equityMinor)} unit={totals.currency ?? ""} delta={major(totals.floatingMinor)} deltaKind="money" caption="floating" emphasis />
            <StatTile label="Free margin" value={m(totals.freeMarginMinor)} unit={totals.currency ?? ""} caption={`${m(totals.usedMarginMinor)} in use`} />
        {totals.demoCount > 0 && (
          <p className="col-span-full flex items-center gap-2 text-[12px] text-ink-3 -mb-1">
            <Badge tone="demo">Demo excluded</Badge>
            These figures cover your live account{totals.accountCount === 1 ? "" : "s"} only.{" "}
            {totals.demoCount} demo account{totals.demoCount === 1 ? "" : "s"} {totals.demoCount === 1 ? "holds" : "hold"} simulated funds, shown on its own card below.
          </p>
        )}
            <StatTile label="Open positions" value={String(totals.openPositions)} caption={`across ${totals.accountCount} accounts`} />
            <StatTile label="Lifetime P&L" value={m(totals.totalPnlMinor)} unit={totals.currency ?? ""} caption="realised + floating" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => <AccountCard key={a.id} account={a} />)}
          </div>
        </>
      ) : (
        <div className="bg-surface border border-line rounded-[10px] shadow-e1">
          <EmptyState
            icon={Briefcase}
            title="Your trading workspace is ready"
            description="Open your first account to fund it, explore the markets and start building a track record. It takes about five minutes."
            action={<LinkButton href="/app/accounts/new" variant="primary" size="lg">Open a live account</LinkButton>}
            secondary={<LinkButton href="/app/accounts/new?type=demo" variant="secondary" size="lg">Try a demo account</LinkButton>}
          />
        </div>
      )}
    </div>
  );
}
