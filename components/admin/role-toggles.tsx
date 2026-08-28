"use client";

import * as React from "react";
import { setUserRole, type ActionResult } from "@/lib/admin/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

const ROLES = ["SUPPORT", "COMPLIANCE", "ADMIN"] as const;

export function RoleToggles({ userId, current }: { userId: string; current: string[] }) {
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  return (
    <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-4 flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        {ROLES.map((r) => {
          const has = current.includes(r);
          return (
            <Button
              key={r}
              variant={has ? "danger" : "secondary"}
              size="sm"
              disabled={pending}
              onClick={() => startTransition(async () => setResult(await setUserRole(userId, r, !has)))}
            >
              {has ? `Revoke ${r.toLowerCase()}` : `Grant ${r.toLowerCase()}`}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-ink-3">Currently:</span>
        {current.length ? current.map((r) => <Badge key={r} tone={r === "CLIENT" ? "neutral" : "warning"}>{r.toLowerCase()}</Badge>)
                        : <span className="text-[12px] text-ink-4">none</span>}
      </div>
      {result && (
        <span className={cn("text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
          {result.ok ? (result.message ?? "Done") : result.error}
        </span>
      )}
    </div>
  );
}
