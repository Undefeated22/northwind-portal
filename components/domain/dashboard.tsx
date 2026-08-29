import Link from "next/link";
import {
  Briefcase, ArrowDownToLine, PlusCircle, Trophy, ArrowRight, Receipt,
  ArrowUpFromLine, ArrowLeftRight, ShieldCheck, Gift, CandlestickChart,
} from "lucide-react";
import { requireUser, getPortfolio, getKycCase, getRecentActivity } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { PageHeader, Section } from "@/components/ui/page";
import { StatTile, DeltaValue } from "@/components/data/figures";
import { AllocationDonut } from "@/components/data/donut";
import { ConfiguredChart } from "@/components/data/configured-chart";
import { getSurfaceCharts } from "@/lib/analytics/fetch";
import { AccountCard } from "./account-card";
import { VerificationCard } from "./verification-status";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatAmount, formatDate, formatRelative } from "@/lib/format";

/**
 * Totals carry the currency getPortfolio derived, not a literal. When accounts
 * disagree the sum has no single currency, so none is shown rather than a
 * wrong one — an implied 1:1 rate is the failure this codebase does not make.
 */
const money = (minor: bigint, currency: string | null, scale = 2) =>
  formatAmount({ minor, currency: currency ?? "USD", scale });
const major = (minor: bigint, scale = 2) => Number(minor) / 10 ** scale;

const ACTIVITY_ICON: Record<string, typeof Receipt> = {
  DEPOSIT: ArrowDownToLine,
  WITHDRAWAL: ArrowUpFromLine,
  INTERNAL_TRANSFER: ArrowLeftRight,
  TRADING: CandlestickChart,
  FUNDING: ArrowDownToLine,
  SECURITY: ShieldCheck,
  SYSTEM: ShieldCheck,
  REWARD: Gift,
  PROMOTION: Gift,
  COMPETITION: Trophy,
};

/** FX is an acronym; title-casing it produces "Fx". */
const ASSET_CLASS_LABEL: Record<string, string> = {
  FX: "FX",
  METALS: "Metals",
  INDICES: "Indices",
  CRYPTO: "Crypto",
  ENERGY: "Energy",
  SHARES: "Shares",
};

/**
 * The instant this request rendered. Read through a function rather than inline,
 * because a clock read in a component body is impure even on the server — the
 * same convention as app/app/competitions/page.tsx.
 */
function renderInstant(): number {
  return Date.now();
}

export async function Dashboard() {
  // Four reads, all memoised by the DAL, all scoped to the signed-in user.
  const [user, portfolio, kyc, activity, charts, competition] = await Promise.all([
    requireUser(),
    getPortfolio(),
    getKycCase(),
    getRecentActivity(5),
    getSurfaceCharts("CLIENT_DASHBOARD"),
    // The card below described "Autumn Trading Cup", "Live" and "ends in 12
    // days" as three hardcoded strings while these rows sat unread.
    db.competition.findFirst({
      where: { status: "LIVE" },
      orderBy: { endsAt: "asc" },
      select: { name: true, endsAt: true, status: true },
    }),
  ]);
  const nowMs = renderInstant();

  const { accounts, totals } = portfolio;
  const hasAccounts = accounts.length > 0;
  const dayPnl = major(totals.floatingMinor);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title={`Good afternoon, ${user.name.split(" ")[0]}`}
        description={
          hasAccounts
            ? `${totals.accountCount} ${totals.accountCount === 1 ? "account" : "accounts"} · ${totals.openPositions} open ${totals.openPositions === 1 ? "position" : "positions"}`
            : "Let's get your first trading account open."
        }
        actions={
          <>
            <LinkButton href="/app/funding/deposit" variant="secondary" size="md">
              <ArrowDownToLine aria-hidden /> Deposit
            </LinkButton>
            <LinkButton href="/app/accounts/new" variant="primary" size="md">
              <PlusCircle aria-hidden /> Open account
            </LinkButton>
          </>
        }
      />

      {/* Money first — the question every user opens the portal to answer. */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {totals.demoCount > 0 && (
          <p className="col-span-full flex items-center gap-2 text-[12px] text-ink-3 -mb-1">
            <Badge tone="demo">Demo excluded</Badge>
            These figures cover your live account{totals.accountCount === 1 ? "" : "s"} only.{" "}
            {totals.demoCount} demo account{totals.demoCount === 1 ? "" : "s"} {totals.demoCount === 1 ? "holds" : "hold"} simulated funds shown on its own card below.
          </p>
        )}
        <StatTile label="Total equity" value={money(totals.equityMinor, totals.currency)} unit={totals.currency ?? ""} delta={dayPnl} deltaKind="money" caption="floating" emphasis />
        <StatTile label="Balance" value={money(totals.balanceMinor, totals.currency)} unit={totals.currency ?? ""} caption="settled funds" />
        <StatTile label="Free margin" value={money(totals.freeMarginMinor, totals.currency)} unit={totals.currency ?? ""} caption={`${money(totals.usedMarginMinor, totals.currency)} in use`} />
        <StatTile
          label="Floating P&L"
          value={money(totals.floatingMinor < 0n ? -totals.floatingMinor : totals.floatingMinor, totals.currency)}
          unit={totals.currency ?? ""}
          delta={totals.equityMinor ? (Number(totals.floatingMinor) / Number(totals.equityMinor)) * 100 : 0}
          caption="of equity"
        />
        <StatTile label="Lifetime P&L" value={money(totals.totalPnlMinor, totals.currency)} unit={totals.currency ?? ""} caption="realised + floating" />
        <StatTile label="Accounts" value={String(totals.accountCount)} caption={`${totals.openPositions} open positions`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex flex-col gap-4">
          {charts.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {charts.map((c) => <ConfiguredChart key={c.key} chart={c} />)}
            </div>
          )}

          <Section
            title={hasAccounts ? "Trading accounts" : undefined}
            actions={hasAccounts ? <LinkButton href="/app/accounts" variant="quiet" size="sm">View all <ArrowRight aria-hidden /></LinkButton> : undefined}
          >
            {hasAccounts ? (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {accounts.map((a) => <AccountCard key={a.id} account={a} />)}
              </div>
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
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          {kyc && user.kycStatus !== "approved" && (
            <VerificationCard
              kycStatus={user.kycStatus}
              steps={kyc.steps}
              done={kyc.done}
              total={kyc.total}
              next={kyc.next}
            />
          )}

          {totals.openPositions > 0 && totals.exposureByClass.length > 0 && (
            <div className="bg-surface border border-line rounded-[10px] shadow-e1">
              <div className="px-4 py-3 border-b border-line">
                <h2 className="text-[14px] font-semibold text-ink">Exposure by asset class</h2>
                <p className="text-[12.5px] text-ink-3 mt-0.5">Share of used margin</p>
              </div>
              <div className="p-4">
                <AllocationDonut
                  data={totals.exposureByClass.map((e, i) => ({
                    label: ASSET_CLASS_LABEL[e.assetClass] ?? e.assetClass,
                    value: (Number(e.marginMinor) / Number(totals.usedMarginMinor || 1n)) * 100,
                    slot: (i % 5) + 1,
                  }))}
                />
              </div>
            </div>
          )}

          <div className="bg-surface border border-line rounded-[10px] shadow-e1">
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line">
              <h2 className="text-[14px] font-semibold text-ink">Recent activity</h2>
              <Link href="/app/reports/transactions" className="text-[12.5px] text-accent hover:underline underline-offset-4">
                All transactions
              </Link>
            </div>
            {activity.transactions.length || activity.notifications.length ? (
              <ul className="divide-y divide-line">
                {activity.transactions.map((t) => {
                  const Icon = ACTIVITY_ICON[t.kind] ?? Receipt;
                  return (
                    <li key={t.id} className="flex items-start gap-3 px-4 py-2.5">
                      <span className="grid place-items-center size-7 rounded-[7px] bg-sunken text-ink-3 shrink-0 mt-0.5">
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-ink leading-snug capitalize">
                          {t.kind.toLowerCase().replace(/_/g, " ")}
                        </p>
                        <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                          {t.reference} · {formatRelative(t.createdAt)}
                        </p>
                      </div>
                      {t.status !== "COMPLETED" && (
                        <Badge tone={t.status === "PENDING" ? "warning" : "neutral"}>{t.status.toLowerCase()}</Badge>
                      )}
                    </li>
                  );
                })}
                {activity.notifications.slice(0, 3).map((n) => {
                  const Icon = ACTIVITY_ICON[n.channel] ?? Receipt;
                  return (
                    <li key={n.id} className="flex items-start gap-3 px-4 py-2.5">
                      <span className="grid place-items-center size-7 rounded-[7px] bg-sunken text-ink-3 shrink-0 mt-0.5">
                        <Icon className="size-3.5" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] text-ink leading-snug">{n.title}</p>
                        <p className="text-[11.5px] text-ink-3">{n.body} · {formatRelative(n.createdAt)}</p>
                      </div>
                      {!n.readAt && <span className="size-1.5 rounded-full bg-accent mt-2 shrink-0" aria-hidden />}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState icon={Receipt} title="No activity yet" description="Deposits, trades and rewards will appear here." />
            )}
          </div>

          {competition && (() => {
            // Math.ceil of any positive remainder is at least 1, so a clamped
            // zero could only ever mean "already finished" — the "ends today"
            // branch fired for a competition that had ended, permanently.
            const msLeft = competition.endsAt.getTime() - nowMs;
            const ended = msLeft <= 0;
            const daysLeft = Math.ceil(msLeft / 86_400_000);
            return (
              <Link
                href="/app/competitions"
                className="group relative overflow-hidden rounded-[10px] border border-line bg-surface shadow-e1 p-4 flex items-start gap-3 hover:border-accent-line transition-colors"
              >
                <span className="grid place-items-center size-9 rounded-[9px] bg-accent-soft text-accent shrink-0">
                  <Trophy className="size-4.5" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="text-[13.5px] font-semibold text-ink">{competition.name}</span>
                    <Badge tone={ended ? "neutral" : "accent"}>{ended ? "Ended" : "Live"}</Badge>
                  </span>
                  <span className="block text-[12.5px] text-ink-3 mt-0.5">
                    Simulated prize pool ·{" "}
                    {ended
                      ? `ended ${formatDate(competition.endsAt)}`
                      : `ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`}.
                    {" "}Ranked on risk-adjusted return.
                  </span>
                </span>
                <ArrowRight className="size-4 text-ink-4 shrink-0 mt-1 group-hover:text-accent transition-colors" aria-hidden />
              </Link>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

export { DeltaValue };
