import { ShieldAlert, ArrowRight, Clock } from "lucide-react";
import type { KycStepView } from "@/lib/auth/dal";
import { LinkButton } from "@/components/ui/button";

/**
 * The gate owns the route. When it renders, the catalogue behind it does NOT —
 * the reference showed the full method list greyed out beneath its gate, which
 * left the user scrolling a long list of things they could not click.
 *
 * This is the UI consequence of the server guard, never a substitute for it.
 */
export function KycGate({
  action, kycStatus, done, total, next,
}: {
  action: string;
  kycStatus: "incomplete" | "in-review" | "approved" | "action-required";
  done: number;
  total: number;
  next: KycStepView | null;
}) {
  const reviewing = kycStatus === "in-review";

  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 px-6 py-12 flex flex-col items-center text-center gap-4">
      <div className={`grid place-items-center size-12 rounded-[12px] ${reviewing ? "bg-accent-soft text-accent" : "bg-warn-soft text-warn"}`}>
        {reviewing ? <Clock className="size-5" aria-hidden /> : <ShieldAlert className="size-5" aria-hidden />}
      </div>

      <div className="max-w-[52ch] flex flex-col gap-1.5">
        <h2 className="text-[17px] font-semibold text-ink">
          {reviewing ? "We're reviewing your documents" : `Verify your identity to ${action}`}
        </h2>
        <p className="text-[13.5px] text-ink-2 leading-relaxed">
          {reviewing
            ? "Most reviews finish within one business day. We'll notify you the moment there's a decision, and funding unlocks automatically."
            : `Financial regulations require us to confirm who you are before you can ${action}. It takes about five minutes and unlocks live accounts, deposits and withdrawals.`}
        </p>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1" role="img" aria-label={`${done} of ${total} steps complete`}>
          {Array.from({ length: total }).map((_, i) => (
            <span key={i} className={`h-1.5 w-8 rounded-full ${i < done ? (reviewing ? "bg-accent" : "bg-warn") : "bg-line-2"}`} />
          ))}
        </div>
        <span className="text-[12.5px] font-[family-name:var(--font-mono)] tabular-nums text-ink-3">{done}/{total}</span>
      </div>

      {!reviewing && (
        <>
          {next && <p className="text-[12.5px] text-ink-3">Next step: <span className="text-ink-2 font-medium">{next.label}</span></p>}
          <LinkButton href="/app/verify" variant="primary" size="lg" className="mt-1">
            Continue verification <ArrowRight aria-hidden />
          </LinkButton>
        </>
      )}
    </div>
  );
}
