"use client";

import * as React from "react";
import { revokeConsent } from "@/lib/integrations/actions";
import { Button } from "@/components/ui/button";

export function RevokeConsentButton({ integrationKey }: { integrationKey: string }) {
  const [pending, startTransition] = React.useTransition();
  return (
    <Button
      variant="quiet"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(async () => { await revokeConsent(integrationKey); })}
    >
      {pending ? "Withdrawing…" : "Withdraw"}
    </Button>
  );
}
