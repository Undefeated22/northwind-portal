import { Lock } from "lucide-react";
import { LinkButton } from "@/components/ui/button";

/**
 * A refusal, not an error page. The person is legitimately staff — they simply
 * do not hold this capability, and saying which one is more useful than a 403.
 */
export function Forbidden({ needed }: { needed: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface shadow-e1 px-6 py-12 flex flex-col items-center text-center gap-3">
      <span className="grid place-items-center size-12 rounded-[12px] bg-warn-soft text-warn">
        <Lock className="size-5" aria-hidden />
      </span>
      <h1 className="text-[17px] font-semibold text-ink">You do not have access to this</h1>
      <p className="text-[13.5px] text-ink-2 max-w-[52ch] leading-relaxed">
        This area needs the <span className="font-medium text-ink">{needed.toLowerCase()}</span> capability,
        which your role does not include. Ask an administrator if you need it.
      </p>
      <LinkButton href="/admin" variant="secondary" size="md" className="mt-1">Back to the back office</LinkButton>
    </div>
  );
}
