"use client";

import * as React from "react";
import { ShieldQuestion, ArrowRight, Info, RotateCcw } from "lucide-react";
import { grantConsent } from "@/lib/integrations/actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/field";
import type { IntegrationView, ConsentState } from "@/lib/integrations/consent";

const WHY: Record<string, string> = {
  never: "Before this service can load, we need your agreement to share the data listed below.",
  revoked: "You previously withdrew consent for this service. It will not load until you agree again.",
  outdated:
    "The terms for this service have changed since you last agreed. Please review the current version.",
};

/**
 * Consent, as a full page state rather than a modal over content that has
 * already loaded.
 *
 * The reference showed a modal on top of a page whose vendor frame was already
 * mounting — so the request left before anyone agreed to anything. Here nothing
 * about the service is fetched until this returns.
 */
export function ConsentGate({
  integration,
  state,
}: {
  integration: IntegrationView;
  state: Extract<ConsentState, { status: "needed" }>;
}) {
  const [accepted, setAccepted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const shares = integration.dataShared.split(";").map((s) => s.trim()).filter(Boolean);

  return (
    <div className="mx-auto max-w-[640px] bg-surface border border-line rounded-card shadow-e1 overflow-hidden">
      <div className="flex items-start gap-3 px-5 py-4 border-b border-line bg-sunken">
        <span className="grid place-items-center size-9 rounded-control bg-accent-soft text-accent shrink-0">
          {state.reason === "outdated" ? <RotateCcw className="size-4.5" aria-hidden /> : <ShieldQuestion className="size-4.5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[16px] font-semibold text-ink">{integration.displayName}</h1>
          <p className="text-[12.5px] text-ink-3 mt-0.5">Provided by {integration.vendor}</p>
        </div>
        <Badge tone="neutral">v{integration.currentTermsVersion}</Badge>
      </div>

      <div className="p-5 flex flex-col gap-4">
        <p className="text-[13.5px] text-ink-2 leading-relaxed">{WHY[state.reason]}</p>

        {state.reason === "outdated" && state.previousVersion && (
          <p className="text-[12.5px] text-ink-3">
            You accepted version {state.previousVersion}; the current version is {integration.currentTermsVersion}.
          </p>
        )}

        {/* The concrete list, not a paragraph of prose nobody reads. */}
        <div className="rounded-control border border-line bg-sunken/60 p-3.5">
          <p className="label mb-2">What this service receives</p>
          <ul className="flex flex-col gap-1.5">
            {shares.map((item) => (
              <li key={item} className="flex items-start gap-2 text-[13px] text-ink-2">
                <span className="mt-1.5 size-1 rounded-full bg-ink-4 shrink-0" aria-hidden />
                {item}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex gap-2.5 rounded-control bg-accent-soft px-3 py-2.5">
          <Info className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
          <p className="text-[12.5px] text-ink-2 leading-relaxed">
            Nothing is sent to {integration.vendor} until you agree. You can withdraw consent at any time
            from Security, and the service stops loading immediately.
          </p>
        </div>

        <div className="pt-1">
          <Checkbox
            id="consent-accept"
            checked={accepted}
            onChange={(e) => setAccepted(e.currentTarget.checked)}
            label={
              <>
                I have read and agree to the third-party service disclaimer for{" "}
                <strong className="text-ink">{integration.displayName}</strong> (version {integration.currentTermsVersion}).
              </>
            }
            description="Research and analysis from this provider is information, not advice or a recommendation."
          />
        </div>

        {error && <p className="text-[13px] text-neg" role="alert">{error}</p>}

        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="lg"
            // Disabled until the box is ticked — the one thing the reference got right.
            disabled={!accepted || pending}
            onClick={() =>
              startTransition(async () => {
                setError(null);
                const res = await grantConsent(integration.key);
                if (!res.ok) setError(res.error);
              })
            }
          >
            {pending ? "Recording…" : "Agree and continue"} <ArrowRight aria-hidden />
          </Button>
          <p className="text-[12px] text-ink-3">
            Your agreement is recorded with the version, time and IP address.
          </p>
        </div>
      </div>
    </div>
  );
}
