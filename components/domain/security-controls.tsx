"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { revokeSession, revokeOtherSessions, removeTrustedDevice, type SecurityResult } from "@/lib/security/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

function useSecurityAction() {
  const router = useRouter();
  const [result, setResult] = React.useState<SecurityResult | null>(null);
  const [pending, startTransition] = React.useTransition();
  const run = (fn: () => Promise<SecurityResult>) =>
    startTransition(async () => {
      setResult(null);
      const r = await fn();
      setResult(r);
      if (r.ok) router.refresh();
    });
  return { result, pending, run };
}

function Msg({ result }: { result: SecurityResult | null }) {
  if (!result) return null;
  return (
    <span className={cn("text-[12px]", result.ok ? "text-pos" : "text-neg")}>
      {result.ok ? result.message : result.error}
    </span>
  );
}

export function RevokeSessionButton({ sessionId }: { sessionId: string }) {
  const { result, pending, run } = useSecurityAction();
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="quiet" size="sm" disabled={pending} onClick={() => run(() => revokeSession(sessionId))}>
        {pending ? "Ending…" : "Revoke"}
      </Button>
      <Msg result={result} />
    </span>
  );
}

export function RevokeOthersButton({ count }: { count: number }) {
  const { result, pending, run } = useSecurityAction();
  if (count < 1) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => revokeOtherSessions())}>
        {pending ? "Signing out…" : `Sign out ${count} other device${count === 1 ? "" : "s"}`}
      </Button>
      <Msg result={result} />
    </span>
  );
}

export function RemoveDeviceButton({ deviceId }: { deviceId: string }) {
  const { result, pending, run } = useSecurityAction();
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="quiet" size="sm" disabled={pending} onClick={() => run(() => removeTrustedDevice(deviceId))}>
        {pending ? "Removing…" : "Remove"}
      </Button>
      <Msg result={result} />
    </span>
  );
}
