import type { Metadata } from "next";
import Link from "next/link";
import { Users, BadgeCheck, Wallet, LifeBuoy, ArrowRight, TriangleAlert } from "lucide-react";
import { getOverview, getSignupTrend, requireStaff } from "@/lib/admin/dal";
import { StatTile } from "@/components/data/figures";
import { Section } from "@/components/ui/page";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Overview" };

const money = (m: bigint) => formatAmount({ minor: m < 0n ? -m : m, currency: "USD", scale: 2 });

export default async function AdminHome() {
  const staff = await requireStaff();
  if (!staff.permissions.has("analytics.read")) {
    return (
      <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-6">
        <h1 className="text-[18px] font-semibold text-ink">Welcome, {staff.name.split(" ")[0]}</h1>
        <p className="text-[13.5px] text-ink-2 mt-1">
          Your role does not include analytics. Use the navigation for the areas you can reach.
        </p>
      </div>
    );
  }

  const [o, trend] = await Promise.all([getOverview(), getSignupTrend(30)]);
  const peak = Math.max(...trend.map((t) => t.count), 1);

  // Things that need a human, surfaced before the vanity metrics.
  const queues = [
    { label: "Verification cases waiting", n: o.kycPending, href: "/admin/kyc", icon: BadgeCheck },
    { label: "Withdrawals awaiting approval", n: o.withdrawalsPending, href: "/admin/funding", icon: Wallet },
    { label: "Open support tickets", n: o.openTickets, href: "/admin/support", icon: LifeBuoy },
  ].filter((q) => q.n > 0);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Back office</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Everything below is live data. Every change you make from here is audited against your name.
        </p>
      </div>

      {queues.length > 0 && (
        <Section title="Needs attention">
          <div className="grid gap-3 sm:grid-cols-3">
            {queues.map((q) => (
              <Link
                key={q.href}
                href={q.href}
                className="flex items-center gap-3 rounded-[10px] border border-warn/40 bg-warn-soft px-4 py-3 hover:border-warn transition-colors"
              >
                <q.icon className="size-5 text-warn shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[19px] font-semibold font-[family-name:var(--font-mono)] tabular-nums text-ink leading-none">
                    {q.n}
                  </p>
                  <p className="text-[12px] text-ink-2 mt-1">{q.label}</p>
                </div>
                <ArrowRight className="size-4 text-warn shrink-0" aria-hidden />
              </Link>
            ))}
          </div>
        </Section>
      )}

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile label="Clients" value={o.users.toLocaleString("en-US")} caption={`${o.activeUsers} active`} emphasis />
        <StatTile label="New in 30 days" value={o.newUsers30.toLocaleString("en-US")} caption="registrations" />
        <StatTile label="Verification rate" value={`${(o.kycCompletionBps / 100).toFixed(1)}%`} caption={`${o.kycApproved} of ${o.kycTotal} approved`} />
        <StatTile label="Trading accounts" value={o.accounts.toLocaleString("en-US")} caption={`${o.liveAccounts} live`} />
        <StatTile label="Deposits" value={money(o.depositsMinor)} unit="USD" caption="lifetime, from the ledger" />
        <StatTile label="Withdrawals" value={money(o.withdrawalsMinor)} unit="USD" caption="lifetime, from the ledger" />
        <StatTile label="Copy followers" value={o.followers.toLocaleString("en-US")} caption={`${o.providers} active strategies`} />
        <StatTile label="Reward redemptions" value={o.redemptions.toLocaleString("en-US")} caption={`${o.competitionEntrants} competition entrants`} />
      </div>

      <Section title="Registrations" description="Last 30 days">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-4">
          <div className="flex items-end gap-[3px] h-[110px]">
            {trend.map((d) => (
              <div
                key={d.date}
                className="flex-1 min-w-0 rounded-t-[2px] bg-accent/70 hover:bg-accent transition-colors"
                style={{ height: `${Math.max(2, (d.count / peak) * 100)}%` }}
                title={`${d.date}: ${d.count}`}
                role="img"
                aria-label={`${d.date}: ${d.count} registrations`}
              />
            ))}
          </div>
          <div className="flex justify-between mt-2 text-[10.5px] text-ink-4 font-[family-name:var(--font-mono)]">
            <span>{trend[0]?.date}</span>
            <span>{trend[trend.length - 1]?.date}</span>
          </div>
        </div>
      </Section>

      <div className="flex gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 shadow-e1">
        <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
        <p className="text-[12.5px] text-ink-2 leading-relaxed">
          This is a prototype against simulated data. Approving a withdrawal here moves nothing real, but the
          controls, permissions and audit trail behave exactly as they would in production.
        </p>
      </div>
    </div>
  );
}
