import type { Metadata } from "next";
import { BadgeCheck } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { KycCaseRow } from "@/components/admin/kyc-case-row";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Verification" };

export default async function AdminKycPage() {
  const gate = await checkPermission("kyc.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const staff = gate.staff;
  const canDecide = staff.permissions.has("kyc.decide");

  const cases = await db.kycCase.findMany({
    where: { status: { in: ["IN_REVIEW", "ACTION_REQUIRED", "IN_PROGRESS", "APPROVED", "REJECTED"] } },
    orderBy: [{ submittedAt: "desc" }, { createdAt: "desc" }],
    take: 50,
    select: {
      id: true, status: true, level: true, cycle: true, submittedAt: true, decidedAt: true,
      decisionReason: true, riskRating: true, isPep: true, sanctionsResult: true,
      user: {
        select: {
          id: true, email: true, createdAt: true,
          // Only what the row renders. dateOfBirth, nationality and phone were
          // selected here and never displayed, so every listed client's personal
          // details were serialised into the page for anyone with the payload.
          profile: { select: { displayName: true } },
        },
      },
      steps: { orderBy: { ordinal: "asc" }, select: { key: true, label: true, status: true, payload: true } },
      documents: { select: { id: true, kind: true, status: true, mimeType: true, sizeBytes: true } },
    },
  });

  const queue = cases.filter((c) => ["IN_REVIEW", "ACTION_REQUIRED"].includes(c.status));
  const inProgress = cases.filter((c) => c.status === "IN_PROGRESS");
  const decided = cases.filter((c) => ["APPROVED", "REJECTED"].includes(c.status));

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Verification</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Cases waiting on a decision, with the answers the applicant gave.
          {!canDecide && " Your role can read these but not decide them."}
        </p>
      </div>

      <Section title={`Awaiting decision (${queue.length})`}>
        {queue.length ? (
          <div className="flex flex-col gap-3">
            {queue.map((c) => <KycCaseRow key={c.id} kycCase={c} canDecide={canDecide} />)}
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={BadgeCheck} title="Nothing waiting" description="Every submitted case has been decided." />
          </div>
        )}
      </Section>

      {inProgress.length > 0 && (
        <Section title={`Still being filled in (${inProgress.length})`} description="Not yet submitted — nothing to decide.">
          <ul className="flex flex-col gap-2">
            {inProgress.map((c) => (
              <li key={c.id} className="flex items-center gap-3 rounded-[10px] border border-line bg-surface shadow-e1 px-4 py-2.5">
                <span className="text-[13px] text-ink flex-1">{c.user.profile?.displayName ?? c.user.email}</span>
                <span className="text-[12px] text-ink-3">
                  {c.steps.filter((s) => s.status === "COMPLETE").length} of {c.steps.length} steps
                </span>
                <Badge tone="neutral">in progress</Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {decided.length > 0 && (
        <Section title="Recently decided">
          <ul className="flex flex-col gap-2">
            {decided.slice(0, 10).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-[10px] border border-line bg-surface shadow-e1 px-4 py-2.5">
                <span className="text-[13px] text-ink flex-1 min-w-[160px]">{c.user.profile?.displayName ?? c.user.email}</span>
                {c.decisionReason && <span className="text-[12px] text-ink-3 truncate max-w-[300px]">{c.decisionReason}</span>}
                <Badge tone={c.status === "APPROVED" ? "positive" : "negative"}>{c.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
