import { ShieldCheck, Link2 } from "lucide-react";
import { getPortfolio } from "@/lib/auth/dal";
import { mockTradingPlatformProvider } from "@/lib/providers/trading-platform";
import { demoSecretRef } from "@/lib/providers/secret-ref";
import { ToolPanel } from "../provider-frame";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

/**
 * Connecting a trading workspace — WITHOUT asking for a password.
 *
 * The reference rendered a vendor login form inside an iframe: login name,
 * password, broker, remember me. That asks a client to type a live trading
 * credential into a document the portal does not control, and it means the
 * vendor holds the credential from then on.
 *
 * Here the portal already knows which accounts you own. Choosing one brokers a
 * short-lived, scoped session token on the server. No password is collected,
 * stored, or forwarded — there is no field for one, by design.
 */
export async function HubxTool() {
  const { accounts } = await getPortfolio();
  const live = accounts.filter((a) => a.kind !== "DEMO");

  if (!live.length) {
    return (
      <EmptyState
        icon={Link2}
        title="No account to connect"
        description="HUBx connects to one of your live trading accounts. Open one and it will appear here."
        action={<LinkButton href="/app/accounts/new" variant="primary" size="lg">Open a live account</LinkButton>}
      />
    );
  }

  // Session brokering happens server-side; the token never reaches the browser
  // in a form the vendor could persist.
  const session = await mockTradingPlatformProvider
    .brokerSession({ accountId: "acc-1", credentialRef: demoSecretRef("mt5", live[0].number) })
    .catch(() => null);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px] items-start">
      <ToolPanel title="Connect a trading workspace">
        <div className="p-4 flex flex-col gap-3">
          <p className="text-[13px] text-ink-2 leading-relaxed">
            Pick the account to connect. We broker a short-lived session on your behalf — you are not
            asked for a trading password, and none is sent to HUBx.
          </p>

          <ul className="flex flex-col gap-2">
            {live.map((a) => (
              <li
                key={a.id}
                className="flex items-center gap-3 rounded-[8px] border border-line bg-surface px-3.5 py-3"
              >
                <span className="grid place-items-center size-8 rounded-[8px] bg-accent-soft text-accent shrink-0">
                  <Link2 className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-medium text-ink">{a.nickname}</p>
                  <p className="text-[11.5px] font-[family-name:var(--font-mono)] text-ink-3">
                    #{a.number} · {a.platform} · 1:{a.leverage}
                  </p>
                </div>
                <Button variant="secondary" size="sm">Connect</Button>
              </li>
            ))}
          </ul>

          <div className="flex gap-2.5 rounded-[8px] bg-pos-soft px-3 py-2.5 mt-1">
            <ShieldCheck className="size-4 text-pos shrink-0 mt-0.5" aria-hidden />
            <p className="text-[12.5px] text-ink-2 leading-relaxed">
              There is deliberately no password field on this screen. The interface that connects a
              platform accepts an opaque secret reference only — it cannot carry a credential even if
              one were supplied.
            </p>
          </div>
        </div>
      </ToolPanel>

      <ToolPanel title="Session">
        <div className="p-4 flex flex-col gap-2.5 text-[12.5px]">
          {session ? (
            <>
              <Field k="Status" v={<Badge tone="positive">Brokered</Badge>} />
              <Field k="Scope" v={<span className="text-ink-2">{session.scope.join(", ")}</span>} />
              <Field
                k="Expires"
                v={<span className="font-[family-name:var(--font-mono)] text-ink-2">{session.expiresAt.slice(11, 19)} UTC</span>}
              />
              <Field
                k="Token"
                v={<span className="font-[family-name:var(--font-mono)] text-ink-3">pst_••••••••</span>}
              />
              <p className="text-[11.5px] text-ink-3 leading-snug pt-2 border-t border-line">
                Short-lived and scoped to the tools this account is entitled to. Revoking consent ends it
                immediately.
              </p>
            </>
          ) : (
            <p className="text-ink-3">No session brokered.</p>
          )}
        </div>
      </ToolPanel>
    </div>
  );
}

function Field({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-ink-3">{k}</span>
      {v}
    </div>
  );
}
