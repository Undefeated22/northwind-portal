import type { Metadata } from "next";
import { requireFundingEligible, getKycCase, getPortfolio, GateError, requireUser } from "@/lib/auth/dal";
import { KycGate } from "@/components/domain/kyc-gate";
import { DepositFlow } from "@/components/domain/deposit-flow";

export const metadata: Metadata = { title: "Deposit" };

export default async function DepositPage() {
  // THE gate. Server-side, before anything is fetched or rendered. A client that
  // skips the page and posts straight to the action still lands here.
  try {
    await requireFundingEligible();
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    const [user, kyc] = await Promise.all([requireUser(), getKycCase()]);
    // The catalogue is not fetched, let alone rendered.
    return (
      <KycGate
        action="deposit funds"
        kycStatus={user.kycStatus}
        done={kyc?.done ?? 0}
        total={kyc?.total ?? 5}
        next={kyc?.next ?? null}
      />
    );
  }

  const { accounts } = await getPortfolio();
  return <DepositFlow accounts={accounts.filter((a) => a.kind !== "DEMO").map((a) => ({
    id: a.id, number: a.number, nickname: a.nickname, kind: a.kind,
    currency: a.currency, balanceMinor: a.balanceMinor, scale: a.scale,
  }))} />;
}
