import type { Metadata } from "next";
import { Compass } from "lucide-react";
import { listProviders, getFollowedSlugs, type ProviderSort, type RiskFilter } from "@/lib/copy/queries";
import { ProviderCard } from "@/components/domain/copy/provider-card";
import { DiscoverFilters } from "@/components/domain/copy/discover-filters";
import { PageHeader } from "@/components/ui/page";
import { TabNav } from "@/components/ui/tab-nav";
import { EmptyState } from "@/components/ui/states";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Discover" };

const TABS = [
  { label: "Discover", href: "/app/copy/discover" },
  { label: "Following", href: "/app/copy/following" },
];

const SORTS = ["quality", "return", "risk", "drawdown", "followers", "newest"];
const RISKS = ["all", "low", "moderate", "high", "extreme"];

export default async function DiscoverPage({ searchParams }: PageProps<"/app/copy/discover">) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };

  const sort = (SORTS.includes(one("sort") ?? "") ? one("sort") : "quality") as ProviderSort;
  const risk = (RISKS.includes(one("risk") ?? "") ? one("risk") : "all") as RiskFilter;
  const search = one("q") ?? "";

  const [providers, followed] = await Promise.all([
    listProviders({ sort, risk, search: search || undefined }),
    getFollowedSlugs(),
  ]);

  // One shared y-range, so a flat curve looks flat next to a volatile one
  // instead of each card being auto-scaled to look equally dramatic.
  const all = providers.flatMap((p) => p.equityCurve);
  const domain: [number, number] | undefined =
    all.length ? [Math.min(...all), Math.max(...all)] : undefined;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Copy trading"
        description="Follow another trader's strategy. Every strategy here shows what it risked to earn its return."
      >
        <TabNav items={TABS} />
      </PageHeader>

      <DiscoverFilters sort={sort} risk={risk} search={search} />

      {providers.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {providers.map((p) => (
            <ProviderCard key={p.id} provider={p} followed={followed.has(p.slug)} domain={domain} />
          ))}
        </div>
      ) : (
        <div className="bg-surface border border-line rounded-card shadow-e1">
          <EmptyState
            variant="filtered"
            icon={Compass}
            title="No strategies match these filters"
            description="Try a wider risk band, or clear the search."
            action={<LinkButton href="/app/copy/discover" variant="secondary" size="md">Clear filters</LinkButton>}
          />
        </div>
      )}

      <p className="text-[12px] text-ink-3 max-w-[80ch]">
        Performance shown is illustrative. Past results do not predict future returns, and copying a strategy puts your
        own capital at risk. Nothing here is advice or a recommendation.
      </p>
    </div>
  );
}
