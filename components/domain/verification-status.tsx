"use client";

import * as React from "react";
import { ShieldCheck, ShieldAlert, Clock, X, ArrowRight } from "lucide-react";
import type { CurrentUser, KycStepView } from "@/lib/auth/dal";
import { LinkButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";

const COPY: Record<CurrentUser["kycStatus"], { title: string; body: (n: string) => string; cta: string | null; tone: "warn" | "accent" | "pos" | "neg" }> = {
  incomplete: {
    title: "Finish verifying your identity",
    body: (next) => `Next up: ${next}. Verification unlocks funding, live accounts and withdrawals.`,
    cta: "Continue",
    tone: "warn",
  },
  "in-review": {
    title: "Your documents are being reviewed",
    body: () => "Most reviews finish within one business day. We'll notify you as soon as there's a decision.",
    cta: null,
    tone: "accent",
  },
  approved: {
    title: "Your account is fully verified",
    body: () => "All platform features are unlocked.",
    cta: null,
    tone: "pos",
  },
  "action-required": {
    title: "We need one more thing",
    body: (next) => `${next} needs attention before we can approve your account.`,
    cta: "Resolve",
    tone: "neg",
  },
};

const TONE = {
  warn: { bg: "bg-warn-soft", text: "text-warn", pip: "bg-warn" },
  accent: { bg: "bg-accent-soft", text: "text-accent", pip: "bg-accent" },
  pos: { bg: "bg-pos-soft", text: "text-pos", pip: "bg-pos" },
  neg: { bg: "bg-neg-soft", text: "text-neg", pip: "bg-neg" },
} as const;

/** Segmented progress — reads as "3 of 5" at a glance without counting text. */
function Pips({ done, total, tone }: { done: number; total: number; tone: keyof typeof TONE }) {
  return (
    <div className="flex items-center gap-1" role="img" aria-label={`${done} of ${total} steps complete`}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={cn("h-1 w-5 rounded-full transition-colors", i < done ? TONE[tone].pip : "bg-line-2")} />
      ))}
    </div>
  );
}

/**
 * Replaces the reference's fixed striped strip. Approved and in-review states are
 * dismissible; states that actually block the user are not.
 */
export function VerificationBar({
  kycStatus, done, total, next,
}: {
  kycStatus: CurrentUser["kycStatus"];
  done: number;
  total: number;
  next: KycStepView | null;
}) {
  const [dismissed, setDismissed] = React.useState(false);

  const blocking = kycStatus === "incomplete" || kycStatus === "action-required";
  if (kycStatus === "approved" || dismissed) return null;

  const copy = COPY[kycStatus];
  const t = TONE[copy.tone];
  const Icon = copy.tone === "neg" ? ShieldAlert : kycStatus === "in-review" ? Clock : ShieldCheck;

  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-4 sm:px-6 py-2.5 border-b border-line", t.bg)}>
      <Icon className={cn("size-4 shrink-0", t.text)} strokeWidth={2} aria-hidden />
      <div className="flex-1 min-w-[240px]">
        <p className="text-[13px] font-medium text-ink leading-snug">{copy.title}</p>
        <p className="text-[12.5px] text-ink-2 leading-snug">{copy.body(next?.label ?? "")}</p>
      </div>
      <div className="flex items-center gap-2.5">
        <Pips done={done} total={total} tone={copy.tone} />
        <span className="text-[11.5px] font-[family-name:var(--font-mono)] text-ink-3 tabular-nums">{done}/{total}</span>
      </div>
      {copy.cta && (
        <LinkButton href="/app/verify" size="sm" variant="primary" className="shrink-0">
          {copy.cta} <ArrowRight className="size-3.5" aria-hidden />
        </LinkButton>
      )}
      {!blocking && (
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="p-1 rounded text-ink-3 hover:text-ink hover:bg-black/5 dark:hover:bg-white/10"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Fuller treatment for the dashboard, with the step list expanded. */
export function VerificationCard({
  kycStatus, steps, done, total, next,
}: {
  kycStatus: CurrentUser["kycStatus"];
  steps: KycStepView[];
  done: number;
  total: number;
  next: KycStepView | null;
}) {
  const copy = COPY[kycStatus];
  const t = TONE[copy.tone];

  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 overflow-hidden">
      <div className={cn("px-4 py-3 flex items-center gap-3", t.bg)}>
        <ShieldCheck className={cn("size-4", t.text)} aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13.5px] font-semibold text-ink">{copy.title}</p>
        </div>
        <span className="text-[12px] font-[family-name:var(--font-mono)] text-ink-2 tabular-nums">{done}/{total}</span>
      </div>
      <ol className="p-2">
        {steps.map((step, i) => (
          <li key={step.key} className="flex items-center gap-3 px-2 h-9">
            <span
              className={cn(
                "grid place-items-center size-5 rounded-full text-[10px] font-semibold shrink-0",
                step.status === "COMPLETE" && "bg-pos text-white",
                step.status === "CURRENT" && "bg-accent text-accent-fg",
                step.status === "ACTION_REQUIRED" && "bg-neg text-white",
                step.status === "PENDING" && "bg-sunken text-ink-4 border border-line",
              )}
            >
              {step.status === "COMPLETE" ? "✓" : i + 1}
            </span>
            <span className={cn("text-[13px] flex-1", step.status === "PENDING" ? "text-ink-4" : "text-ink-2")}>
              {step.label}
            </span>
            {step.status === "CURRENT" && <span className="text-[11px] text-accent font-medium">Next</span>}
            {step.status === "ACTION_REQUIRED" && <span className="text-[11px] text-neg font-medium">Action needed</span>}
          </li>
        ))}
      </ol>
      {next && (
        <div className="px-3 pb-3">
          <LinkButton href="/app/verify" variant="primary" size="md" className="w-full">
            Continue verification
          </LinkButton>
        </div>
      )}
    </div>
  );
}
