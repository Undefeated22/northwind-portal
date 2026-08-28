import type { Metadata } from "next";
import { Wallet, SlidersHorizontal, Users2 } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { FOUR_EYES_THRESHOLD_MINOR } from "@/lib/admin/permissions";
import { WithdrawalRow } from "@/components/admin/withdrawal-row";
import { LeverageRow } from "@/components/admin/leverage-row";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { EmptyState } from "@/components/ui/states";
import { formatAmount } from "@/lib/format";

export const metadata: Metadata = { title: "Funding" };

export default async function AdminFundingPage() {
  const gate = await checkPermission("funding.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const staff = gate.staff;
  const canApprove = staff.permissions.has("withdrawals.approve");
  const canSecond = staff.permissions.has("withdrawals.second_approve");
  const canLeverage = staff.permissions.has("accounts.leverage");

  const [withdrawals, leverage] = await Promise.all([
    db.withdrawal.findMany({
      where: { status: { in: ["PENDING", "IN_REVIEW"] } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true, asset: true, network: true, destinationAddress: true,
        amountMinor: true, feeMinor: true, currency: true, scale: true, status: true,
        securityConfirmedAt: true, createdAt: true,
        approvedByUserId: true, approvedAt: true,
        user: { select: { id: true, email: true, profile: { select: { displayName: true } } } },
        account: { select: { number: true, nickname: true } },
      },
    }),
    db.leverageRequest.findMany({
      where: { status: { in: ["PENDING", "IN_REVIEW"] } },
      orderBy: { submittedAt: "asc" },
      select: {
        id: true, originalLeverage: true, requestedLeverage: true, submittedAt: true, reason: true,
        user: { select: { email: true, profile: { select: { displayName: true } } } },
        account: { select: { number: true, nickname: true } },
      },
    }),
  ]);

  // Who gave the first approval, so the second approver can see they are second.
  const approverIds = [...new Set(withdrawals.map((w) => w.approvedByUserId).filter(Boolean))] as string[];
  const approvers = approverIds.length
    ? await db.user.findMany({
        where: { id: { in: approverIds } },
        select: { id: true, profile: { select: { displayName: true } } },
      })
    : [];
  const approverName = Object.fromEntries(approvers.map((a) => [a.id, a.profile?.displayName ?? "a colleague"]));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Funding</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Payouts awaiting release and leverage changes awaiting a decision. Withdrawals of{" "}
          {formatAmount({ minor: FOUR_EYES_THRESHOLD_MINOR, currency: "USD", scale: 2 })} USD or more need two
          different approvers.
        </p>
      </div>

      <Section title={`Withdrawals awaiting approval (${withdrawals.length})`}>
        {withdrawals.length ? (
          <div className="flex flex-col gap-3">
            {withdrawals.map((w) => (
              <WithdrawalRow
                key={w.id}
                withdrawal={{
                  ...w,
                  amountMinor: w.amountMinor.toString(),
                  feeMinor: w.feeMinor.toString(),
                  firstApproverName: w.approvedByUserId ? approverName[w.approvedByUserId] : null,
                  isOwnFirstApproval: w.approvedByUserId === staff.id,
                  needsTwo: w.amountMinor >= FOUR_EYES_THRESHOLD_MINOR,
                }}
                canApprove={canApprove}
                canSecond={canSecond}
              />
            ))}
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={Wallet} title="No withdrawals waiting" description="Every payout has been decided." />
          </div>
        )}
      </Section>

      <Section title={`Leverage requests (${leverage.length})`}>
        {leverage.length ? (
          <div className="flex flex-col gap-2">
            {leverage.map((l) => <LeverageRow key={l.id} request={l} canDecide={canLeverage} />)}
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={SlidersHorizontal} title="No leverage requests" description="Nothing awaiting a decision." />
          </div>
        )}
      </Section>
    </div>
  );
}
