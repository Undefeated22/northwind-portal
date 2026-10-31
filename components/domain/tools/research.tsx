import { ArrowUpRight, ArrowDownRight, Newspaper, CalendarClock, Minus } from "lucide-react";
import { db } from "@/lib/db";
import { getPortfolio, requireUser } from "@/lib/auth/dal";
import { mockResearchProvider } from "@/lib/providers/research";
import { ToolPanel } from "../provider-frame";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { formatAmount, formatRelative, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/cn";

const PRINCIPAL = { userId: "portal" };

/**
 * Analyst ideas.
 *
 * Direction is carried by a word and an arrow as well as colour, and every card
 * says plainly that it is information rather than advice — the reference
 * rendered an authoritative-looking "Trade" button under each one with the
 * disclaimer parked in small print at the top of the page.
 */
export async function AnalystIdeas({ limit = 8 }: { limit?: number }) {
  const page = await mockResearchProvider.getIdeas(PRINCIPAL, { limit });

  if (!page.items.length) {
    return <EmptyState icon={Newspaper} title="No ideas available" description="The provider returned nothing for these filters." />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {page.items.map((idea) => {
          const up = idea.direction === "long";
          const Icon = up ? ArrowUpRight : idea.direction === "short" ? ArrowDownRight : Minus;
          return (
            <article key={idea.id} className="rounded-control border border-line bg-surface p-3.5 flex flex-col gap-2.5">
              <header className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-semibold text-ink">{idea.symbol}</h3>
                  <p className="text-[11.5px] text-ink-3">{idea.name}</p>
                </div>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[11px] font-medium",
                    up ? "bg-pos-soft text-pos" : idea.direction === "short" ? "bg-neg-soft text-neg" : "bg-sunken text-ink-3",
                  )}
                >
                  <Icon className="size-3" aria-hidden />
                  {idea.direction === "long" ? "Long" : idea.direction === "short" ? "Short" : "Neutral"}
                </span>
              </header>

              <dl className="grid grid-cols-3 gap-2 text-[12px]">
                {/* Prices are Money (integer minor units + scale). String() on one printed
                    "[object Object]"; the casts that used to sit here hid that from the compiler. */}
                {([["Entry", idea.entry], ["Target", idea.target], ["Stop", idea.stop]] as const).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-ink-3 text-[10.5px]">{k}</dt>
                    <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{formatAmount(v)}</dd>
                  </div>
                ))}
              </dl>

              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-ink-3">Conviction</span>
                <div className="flex gap-0.5" role="img" aria-label={`Conviction ${idea.conviction} of 5`}>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <span key={i} className={cn("h-3 w-1 rounded-full", i < idea.conviction ? "bg-accent" : "bg-line-2")} />
                  ))}
                </div>
                <span className="ml-auto text-[11px] text-ink-4">{formatRelative(idea.publishedAt)}</span>
              </div>

              <p className="text-[11px] text-ink-4 leading-snug pt-1.5 border-t border-line">
                Information, not advice. No position is recommended.
              </p>
            </article>
          );
        })}
      </div>
      {page.hasMore && (
        <p className="text-[12px] text-ink-3">
          Showing {page.items.length} of {page.total}. Paging arrives with the research workspace filters.
        </p>
      )}
    </div>
  );
}

/** News, with sentiment stated as a word and not only as a colour. */
export async function NewsFeed({ limit = 6 }: { limit?: number }) {
  const page = await mockResearchProvider.getNews(PRINCIPAL, { limit });

  if (!page.items.length) {
    return <EmptyState icon={Newspaper} title="No stories" description="Nothing matched these filters." />;
  }

  return (
    <ul className="divide-y divide-line">
      {page.items.map((n) => (
        <li key={n.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3">
          <span
            className={cn(
              "mt-1 shrink-0 rounded-[4px] px-1.5 py-0.5 text-[10px] font-medium",
              n.sentiment === "positive" && "bg-pos-soft text-pos",
              n.sentiment === "negative" && "bg-neg-soft text-neg",
              n.sentiment === "neutral" && "bg-sunken text-ink-3",
            )}
          >
            {n.sentiment}
          </span>
          <div className="min-w-0">
            <h4 className="text-[13px] font-medium text-ink leading-snug">{n.headline}</h4>
            <p className="text-[12px] text-ink-3 mt-0.5 line-clamp-2">{n.summary}</p>
            <p className="text-[11px] text-ink-4 mt-1">
              {n.source} · {formatRelative(n.publishedAt)}
              {n.symbols.length > 0 && <> · {n.symbols.join(", ")}</>}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * Economic calendar, narrowed to the currencies this client is actually exposed
 * to — the quote currency of every instrument they hold open, plus the currency
 * their accounts are denominated in.
 *
 * A trader long EURUSD does not need the Australian print. Where there is no
 * exposure the filter is dropped rather than applied to an empty set, because a
 * new client with no positions should see the calendar, not a blank table.
 */
export async function EconomicCalendar() {
  const { accounts } = await getPortfolio();
  const positions = await db.position.findMany({
    where: { closedAt: null, account: { userId: (await requireUser()).id } },
    select: { instrument: { select: { quoteCurrency: true, baseCurrency: true } } },
  });

  const exposure = new Set<string>();
  for (const a of accounts) exposure.add(a.currency);
  for (const p of positions) {
    exposure.add(p.instrument.quoteCurrency);
    exposure.add(p.instrument.baseCurrency);
  }
  // Metals and crypto are not currencies a central bank prints, so they cannot
  // match a calendar row and would only narrow the list to nothing.
  for (const notFiat of ["XAU", "XAG", "BTC", "ETH"]) exposure.delete(notFiat);

  const currencies = [...exposure];
  const page = await mockResearchProvider.getCalendar(
    PRINCIPAL,
    new Date(Date.UTC(2026, 7, 24)),
    new Date(Date.UTC(2026, 8, 3)),
    { limit: 12, currencies },
  );

  if (!page.items.length) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="Nothing scheduled"
        description={
          currencies.length
            ? `No ${currencies.sort().join(", ")} releases in this window.`
            : "No events in this window."
        }
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      {currencies.length > 0 && (
        <p className="text-[12px] text-ink-3 mb-2">
          Filtered to {currencies.sort().join(", ")} — the currencies your accounts and open positions
          are exposed to.
        </p>
      )}
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="border-b border-line">
            <th className="text-left label !text-[9.5px] px-2 py-1.5">When</th>
            <th className="text-left label !text-[9.5px] px-2 py-1.5">Event</th>
            <th className="text-left label !text-[9.5px] px-2 py-1.5">Ccy</th>
            <th className="text-left label !text-[9.5px] px-2 py-1.5">Impact</th>
            <th className="text-right label !text-[9.5px] px-2 py-1.5">Forecast</th>
            <th className="text-right label !text-[9.5px] px-2 py-1.5">Previous</th>
          </tr>
        </thead>
        <tbody>
          {page.items.map((e) => (
            <tr key={e.id} className="border-b border-line last:border-0 hover:bg-sunken/60">
              <td className="px-2 py-1.5 font-[family-name:var(--font-mono)] tabular-nums text-ink-3 whitespace-nowrap">
                {formatDateTime(e.at)}
              </td>
              <td className="px-2 py-1.5 text-ink">{e.title}</td>
              <td className="px-2 py-1.5 font-[family-name:var(--font-mono)] text-ink-2">{e.currency}</td>
              <td className="px-2 py-1.5">
                <Badge tone={e.impact === "high" ? "negative" : e.impact === "medium" ? "warning" : "neutral"}>
                  {e.impact}
                </Badge>
              </td>
              <td className="px-2 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                {e.forecast ?? "—"}
              </td>
              <td className="px-2 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                {e.previous ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Trading Central: ideas over the asset classes. */
export async function TradingCentralTool() {
  return (
    <div className="flex flex-col gap-3">
      <ToolPanel title="Analyst views">
        <div className="p-3"><AnalystIdeas limit={6} /></div>
      </ToolPanel>
      <ToolPanel title="Market buzz">
        <div className="p-3"><NewsFeed limit={4} /></div>
      </ToolPanel>
    </div>
  );
}

/** Acuity: analysis, news and calendar in one workspace, in our chrome. */
export async function AcuityTool() {
  return (
    <div className="flex flex-col gap-3">
      <ToolPanel title="AnalysisIQ">
        <div className="p-3"><AnalystIdeas limit={6} /></div>
      </ToolPanel>
      <div className="grid gap-3 lg:grid-cols-2">
        <ToolPanel title="NewsIQ">
          <div className="p-3"><NewsFeed limit={5} /></div>
        </ToolPanel>
        <ToolPanel title="Economic calendar">
          <div className="p-3"><EconomicCalendar /></div>
        </ToolPanel>
      </div>
    </div>
  );
}
