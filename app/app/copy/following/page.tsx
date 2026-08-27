import type { Metadata } from "next";
import Link from "next/link";
import { UserCheck, TriangleAlert } from "lucide-react";
import { getFollowing } from "@/lib/copy/queries";
import { PageHeader } from "@/components/ui/page";
import { TabNav } from "@/components/ui/tab-nav";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { riskBand, RISK_LABEL, RISK_TONE, bpsToPct } from "@/lib/copy/risk";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Following" };

const TABS = [
  { label: "Discover", href: "/app/copy/discover" },
  { label: "Following", href: "/app/copy/following" },
];

const MODE: Record<string, string> = {
  FIXED_AMOUNT: "Fixed amount",
  PROPORTIONAL: "Proportional",
  RISK_SCALED: "Risk-scaled",
};

export default async function FollowingPage() {
  const following = await getFollowing();

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Following"
        description="Strategies you copy, which account each runs on, and the drawdown at which it stops."
      >
        <TabNav items={TABS} />
      </PageHeader>

      {following.length ? (
        <ul className="flex flex-col gap-3">
          {following.map((f) => {
            const band = riskBand(f.riskScore);
            return (
              <li key={f.id} className="rounded-[10px] border border-line bg-surface shadow-e1 p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
                <div className="min-w-[180px] flex-1">
                  <Link href={`/app/copy/${f.slug}`} className="text-[14.5px] font-semibold text-ink hover:text-accent">
                    {f.displayName}
                  </Link>
                  <p className="text-[11.5px] text-ink-3 mt-0.5">
                    {f.accountNickname} · #{f.accountNumber} · since {formatDate(f.startedAt)}
                  </p>
                </div>

                <Stat label="Return" value={bpsToPct(f.returnBps, 1)} tone={f.returnBps >= 0 ? "pos" : "neg"} />
                <Stat label="Max drawdown" value={`−${bpsToPct(f.maxDrawdownBps, 1)}`} tone="neg" />
                <Stat label="Mode" value={MODE[f.allocationMode] ?? f.allocationMode} />

                <div className="flex flex-col gap-1.5">
                  <Badge tone={RISK_TONE[band]}>{RISK_LABEL[band]}</Badge>
                  {f.maxDrawdownStopBps !== null && (
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-ink-3">
                      <TriangleAlert className="size-3" aria-hidden />
                      stops at −{bpsToPct(f.maxDrawdownStopBps, 0)}
                    </span>
                  )}
                </div>

                <Badge tone={f.status === "ACTIVE" ? "positive" : "neutral"}>{f.status.toLowerCase()}</Badge>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="bg-surface border border-line rounded-[10px] shadow-e1">
          <EmptyState
            icon={UserCheck}
            title="You're not copying any strategies"
            description="When you follow a provider, their allocation, performance and stop level appear here."
            action={<LinkButton href="/app/copy/discover" variant="primary" size="lg">Browse strategies</LinkButton>}
          />
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "pos" | "neg" }) {
  return (
    <div>
      <p className="label !text-[9.5px]">{label}</p>
      <p className={`text-[14px] font-medium font-[family-name:var(--font-mono)] tabular-nums mt-0.5 ${
        tone === "pos" ? "text-pos" : tone === "neg" ? "text-neg" : "text-ink-2"
      }`}>{value}</p>
    </div>
  );
}
