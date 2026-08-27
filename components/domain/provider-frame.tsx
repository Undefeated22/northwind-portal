import { ExternalLink, ShieldCheck } from "lucide-react";
import { getIntegration, getConsent } from "@/lib/integrations/consent";
import { ConsentGate } from "./consent-gate";
import { EmptyState } from "@/components/ui/states";
import { Badge } from "@/components/ui/badge";
import { TabNav } from "@/components/ui/tab-nav";
import { cn } from "@/lib/cn";

const TOOL_TABS = [
  { label: "Web Trader", href: "/app/tools/web-trader" },
  { label: "Trading Central", href: "/app/tools/trading-central" },
  { label: "HUBx", href: "/app/tools/hubx" },
  { label: "Acuity", href: "/app/tools/acuity" },
];

/**
 * ONE wrapper for every third-party tool.
 *
 * The reference embedded four vendors as four raw iframes: each arrived with its
 * own chrome, its own typography, its own scrollbars and — in one case — its own
 * dark theme inside a light page. The product read as a frame around four
 * different websites.
 *
 * Here the surrounding experience is always ours: our tabs, our header, our
 * theme, our error state. The vendor is credited inside, and what it receives is
 * stated in the open rather than buried in a modal nobody re-reads.
 *
 * Consent is resolved BEFORE any child renders, so an ungranted service causes
 * no request and no data to leave.
 */
export async function ProviderFrame({
  integrationKey,
  title,
  description,
  children,
  toolbar,
}: {
  integrationKey: string;
  title: string;
  description: string;
  children: React.ReactNode;
  toolbar?: React.ReactNode;
}) {
  const integration = await getIntegration(integrationKey);

  if (!integration || !integration.isActive) {
    return (
      <ToolShell title={title} description={description}>
        <div className="bg-surface border border-line rounded-[10px] shadow-e1">
          <EmptyState
            icon={ExternalLink}
            title="This service is unavailable"
            description="The integration is switched off. Nothing was requested from the provider."
          />
        </div>
      </ToolShell>
    );
  }

  const consent = await getConsent(integration);

  // No consent, no content. The children are never even constructed.
  if (consent.status === "needed") {
    return (
      <ToolShell title={title} description={description}>
        <ConsentGate integration={integration} state={consent} />
      </ToolShell>
    );
  }

  return (
    <ToolShell title={title} description={description}>
      <div className="bg-surface border border-line rounded-[10px] shadow-e1 overflow-hidden">
        {/* Vendor attribution and the data statement stay visible while the tool
            is in use, not only at the moment consent was given. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 border-b border-line bg-sunken/70">
          <ShieldCheck className="size-3.5 text-pos shrink-0" aria-hidden />
          <p className="text-[12px] text-ink-3">
            Provided by <span className="text-ink-2 font-medium">{integration.vendor}</span>
            <span className="mx-1.5 text-ink-4">·</span>
            receives {integration.dataShared.split(";")[0]?.trim().toLowerCase()}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Badge tone="demo">Simulated</Badge>
            <a
              href="/app/security"
              className="text-[12px] text-accent hover:underline underline-offset-4"
            >
              Manage consent
            </a>
          </div>
        </div>

        {toolbar && <div className="px-4 py-2.5 border-b border-line">{toolbar}</div>}

        <div className="p-4">{children}</div>
      </div>
    </ToolShell>
  );
}

function ToolShell({
  title, description, children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink leading-tight">{title}</h1>
          <p className="text-[13.5px] text-ink-3 mt-1 max-w-[70ch]">{description}</p>
        </div>
        {/* One tab bar for the whole tool group, in our own idiom — not the
            vendor's, and not three stacked navigation layers. */}
        <TabNav items={TOOL_TABS} />
      </header>
      {children}
    </div>
  );
}

/**
 * The sandbox an embedded vendor document must carry, when a real one replaces
 * the simulated panel. `allow-same-origin` is deliberately absent: combined with
 * `allow-scripts` it hands the framed document our origin, from which it can
 * reach the parent and strip its own sandbox.
 */
export const VENDOR_SANDBOX = ["allow-scripts", "allow-forms", "allow-popups"] as const;

/** Panel used by the simulated tool content so every tool looks like one product. */
export function ToolPanel({
  title, action, children, className,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("rounded-[8px] border border-line bg-canvas/60 overflow-hidden", className)}>
      <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-line">
        <h2 className="label">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
