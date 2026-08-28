"use client";

import * as React from "react";
import { FileText, Check, X, MessageSquareWarning, ShieldAlert } from "lucide-react";
import { decideKycCase, type ActionResult } from "@/lib/admin/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

type Step = { key: string; label: string; status: string; payload: unknown };

type KycCase = {
  id: string;
  status: string;
  level: string;
  cycle: number;
  submittedAt: Date | null;
  riskRating: number | null;
  isPep: boolean;
  sanctionsResult: string;
  user: {
    id: string;
    email: string;
    createdAt: Date;
    profile: { displayName: string | null; dateOfBirth: Date | null; nationality: string | null; phone: string | null } | null;
  };
  steps: Step[];
  documents: { id: string; kind: string; status: string; mimeType: string; sizeBytes: number }[];
};

/**
 * A case with the answers on it.
 *
 * A reviewer deciding blind is not making a decision, so the submitted payload
 * is right here rather than behind another click. A rejection or an information
 * request cannot be submitted without a reason, because the applicant is shown
 * that reason verbatim.
 */
export function KycCaseRow({ kycCase: c, canDecide }: { kycCase: KycCase; canDecide: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const decide = (outcome: "APPROVED" | "REJECTED" | "ACTION_REQUIRED") =>
    startTransition(async () => {
      setResult(null);
      setResult(await decideKycCase({ caseId: c.id, outcome, reason: reason.trim() || undefined }));
    });

  const flagged = c.isPep || c.sanctionsResult === "POTENTIAL_MATCH" || (c.riskRating ?? 0) >= 60;

  return (
    <article className={cn(
      "rounded-[10px] border bg-surface shadow-e1 overflow-hidden",
      flagged ? "border-warn/50" : "border-line",
    )}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-line">
        <div className="min-w-[200px] flex-1">
          <p className="text-[14px] font-medium text-ink">{c.user.profile?.displayName ?? c.user.email}</p>
          <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
            {c.user.email} · cycle {c.cycle}
            {c.submittedAt && <> · submitted {formatRelative(c.submittedAt)}</>}
          </p>
        </div>

        {flagged && (
          <Badge tone="warning"><ShieldAlert className="size-3" aria-hidden /> Needs closer look</Badge>
        )}
        {c.isPep && <Badge tone="warning">PEP</Badge>}
        {c.riskRating !== null && <Badge tone="neutral">risk {c.riskRating}/100</Badge>}
        <Badge tone={c.status === "IN_REVIEW" ? "accent" : "warning"}>{c.status.toLowerCase().replace(/_/g, " ")}</Badge>

        <Button variant="quiet" size="sm" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide answers" : "Review answers"}
        </Button>
      </div>

      {open && (
        <div className="px-4 py-3 border-b border-line bg-sunken/40 flex flex-col gap-3">
          {c.steps.map((s) => (
            <div key={s.key}>
              <p className="label mb-1">
                {s.label}
                <span className={cn("ml-2 normal-case tracking-normal", s.status === "COMPLETE" ? "text-pos" : "text-ink-4")}>
                  {s.status.toLowerCase().replace(/_/g, " ")}
                </span>
              </p>
              {s.payload ? (
                <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-[12.5px]">
                  {Object.entries(s.payload as Record<string, unknown>).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-ink-3">{humanise(k)}</dt>
                      <dd className="text-ink-2 text-right font-[family-name:var(--font-mono)] truncate">
                        {Array.isArray(v) ? v.join(", ") : String(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-[12.5px] text-ink-4">Not answered.</p>
              )}
            </div>
          ))}

          {c.documents.length > 0 && (
            <div>
              <p className="label mb-1">Documents</p>
              <ul className="flex flex-wrap gap-2">
                {c.documents.map((d) => (
                  <li key={d.id} className="inline-flex items-center gap-1.5 rounded-[6px] border border-line bg-surface px-2 py-1 text-[12px] text-ink-2">
                    <FileText className="size-3.5 text-ink-3" aria-hidden />
                    {d.kind.toLowerCase().replace(/_/g, " ")}
                    <span className="text-ink-4">{(d.sizeBytes / 1000).toFixed(0)} kB</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {canDecide ? (
        <div className="px-4 py-3 flex flex-col gap-2.5">
          <label htmlFor={`reason-${c.id}`} className="label">
            Reason — shown to the applicant, required to reject or request more
          </label>
          <textarea
            id={`reason-${c.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            placeholder="e.g. The proof of address is more than three months old."
            className="w-full rounded-[6px] border border-line-2 bg-surface px-3 py-2 text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent resize-y"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="md" disabled={pending} onClick={() => decide("APPROVED")}>
              <Check aria-hidden /> Approve
            </Button>
            <Button variant="secondary" size="md" disabled={pending || !reason.trim()} onClick={() => decide("ACTION_REQUIRED")}>
              <MessageSquareWarning aria-hidden /> Request more
            </Button>
            <Button variant="danger" size="md" disabled={pending || !reason.trim()} onClick={() => decide("REJECTED")}>
              <X aria-hidden /> Reject
            </Button>
            {!reason.trim() && (
              <span className="text-[12px] text-ink-3">A reason is required for anything but an approval.</span>
            )}
            {result && (
              <span className={cn("text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
                {result.ok ? (result.message ?? "Done") : result.error}
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="px-4 py-2.5 text-[12.5px] text-ink-3">
          Your role can read this case but not decide it.
        </p>
      )}
    </article>
  );
}

const humanise = (k: string) =>
  k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).trim();
