import type { Metadata } from "next";
import { requireUser, requireSession, getKycCase } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { VerifyFlow } from "@/components/domain/verify-flow";
import type { StepKey, StepStatus } from "@/lib/kyc/schema";

export const metadata: Metadata = { title: "Verification" };

export default async function VerifyPage() {
  const [user, session, kyc] = await Promise.all([requireUser(), requireSession(), getKycCase()]);

  // Payloads AND statuses come from KycStep, so the flow resumes on any device
  // and completion has exactly one source of truth.
  const steps = kyc
    ? await db.kycStep.findMany({
        where: { caseId: kyc.id, case: { userId: session.userId } },
        select: { key: true, payload: true, status: true },
      })
    : [];

  const saved = Object.fromEntries(
    steps.filter((s) => s.payload !== null).map((s) => [s.key, s.payload]),
  ) as Partial<Record<StepKey, unknown>>;

  const statuses = Object.fromEntries(
    steps.map((s) => [s.key, s.status]),
  ) as Partial<Record<StepKey, StepStatus>>;

  return <VerifyFlow kycStatus={user.kycStatus} saved={saved} statuses={statuses} />;
}
