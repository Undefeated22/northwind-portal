import type { Metadata } from "next";
import { requireFundingEligible, getKycCase, getPortfolio, GateError, requireUser } from "@/lib/auth/dal";
import { KycGate } from "@/components/domain/kyc-gate";
import { WithdrawFlow } from "@/components/domain/withdraw-flow";
import { hasConfirmedFactor } from "@/lib/auth/step-up";

export const metadata: Metadata = { title: "Withdraw" };

export default async function WithdrawPage() {
  try {
    await requireFundingEligible();
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    const [user, kyc] = await Promise.all([requireUser(), getKycCase()]);
    return (
      <KycGate action="withdraw funds" kycStatus={user.kycStatus}
        done={kyc?.done ?? 0} total={kyc?.total ?? 5} next={kyc?.next ?? null} />
    );
  }

  const user = await requireUser();
  const [{ accounts }, twoFactorEnrolled] = await Promise.all([
    getPortfolio(),
    hasConfirmedFactor(user.id),
  ]);
  return (
    <WithdrawFlow
      twoFactorEnrolled={twoFactorEnrolled}
      accounts={accounts
        .filter((a) => a.kind !== "DEMO")
        .map((a) => ({
          id: a.id, number: a.number, nickname: a.nickname,
          currency: a.currency, scale: a.scale, freeMarginMinor: a.freeMarginMinor,
        }))}
    />
  );
}
