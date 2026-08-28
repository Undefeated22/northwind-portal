import type { Metadata } from "next";
import { requireFundingEligible, getKycCase, getPortfolio, GateError, requireUser } from "@/lib/auth/dal";
import { KycGate } from "@/components/domain/kyc-gate";
import { TransferForm } from "@/components/domain/funding-gates";

export const metadata: Metadata = { title: "Transfer" };

export default async function TransferPage() {
  try {
    await requireFundingEligible();
  } catch (error) {
    if (!(error instanceof GateError)) throw error;
    const [user, kyc] = await Promise.all([requireUser(), getKycCase()]);
    return (
      <KycGate action="transfer between accounts" kycStatus={user.kycStatus}
        done={kyc?.done ?? 0} total={kyc?.total ?? 5} next={kyc?.next ?? null} />
    );
  }

  const { accounts } = await getPortfolio();
  // Demo accounts are excluded here as the deposit and withdraw pages already
  // do. The real refusal is in submitTransfer — a filtered list is presentation,
  // not a control — but offering an account the server will reject is its own
  // defect.
  return <TransferForm accounts={accounts.filter((a) => a.kind !== "DEMO")} />;
}
