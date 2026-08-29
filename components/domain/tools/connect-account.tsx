"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, AlertCircle, Link2 } from "lucide-react";
import { connectPlatform, type ConnectResult } from "@/lib/platform/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * Connects one account. The button was previously decorative.
 *
 * What comes back is the session's scope and expiry — never its token. A bearer
 * token handed to a client component lands in the RSC payload and in devtools,
 * which is exactly the exposure this whole flow exists to avoid.
 */
export function ConnectAccountButton({
  accountId, accountNumber,
}: {
  accountId: string;
  accountNumber: string;
}) {
  const router = useRouter();
  const [result, setResult] = React.useState<ConnectResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  const connect = () =>
    startTransition(async () => {
      setResult(null);
      const r = await connectPlatform({ accountId });
      setResult(r);
      if (r.ok) router.refresh();
    });

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Button
        variant="secondary" size="sm" disabled={pending} onClick={connect}
        aria-label={pending ? `Connecting account ${accountNumber}…` : `Connect account ${accountNumber}`}
      >
        <Link2 aria-hidden /> {pending ? "Connecting…" : "Connect"}
      </Button>
      {result && (
        <span
          className={cn(
            "flex items-start gap-1 text-[11.5px] max-w-[240px] text-right",
            result.ok ? "text-pos" : "text-neg",
          )}
        >
          {result.ok
            ? <Check className="size-3 shrink-0 mt-0.5" aria-hidden />
            : <AlertCircle className="size-3 shrink-0 mt-0.5" aria-hidden />}
          <span>{result.ok ? result.message : result.error}</span>
        </span>
      )}
      {result?.ok && (
        <span className="flex flex-wrap gap-1 justify-end">
          {result.session.scope.map((s) => (
            <Badge key={s} tone="accent">{s}</Badge>
          ))}
        </span>
      )}
    </div>
  );
}
