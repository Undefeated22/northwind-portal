import type { Metadata } from "next";
import { db } from "@/lib/db";
import { marketData } from "@/lib/providers/live-market-data";
import { Hero, Section, CtaLink } from "@/components/marketing/blocks";

export const metadata: Metadata = {
  title: "Markets",
  description: "Every instrument, its asset class, its tick size and what it costs to trade — stated before you open an account.",
  alternates: { canonical: "/markets" },
};

const CLASS_BLURB: Record<string, string> = {
  FX: "Quoted to five decimal places, 24 hours from Sunday evening to Friday evening.",
  METALS: "Spot gold and silver, priced against the dollar.",
  INDICES: "Cash CFDs on the major global benchmarks.",
  CRYPTO: "Traded around the clock, including weekends.",
  ENERGY: "Brent and WTI crude, plus natural gas.",
  SHARES: "Single-stock CFDs on large caps.",
};

export default async function MarketsPage() {
  // The typical spread comes from the feed that quotes these instruments, so
  // the page can state a cost rather than only promising one in its description.
  const feed = await marketData.getInstruments();
  const spreadBySymbol = new Map(feed.map((f) => [f.symbol, `${f.typicalSpreadPoints} pts`]));

  const instruments = await db.instrument.findMany({
    where: { isActive: true },
    orderBy: [{ assetClass: "asc" }, { symbol: "asc" }],
    select: {
      id: true, symbol: true, displayName: true, assetClass: true,
      baseCurrency: true, quoteCurrency: true, priceScale: true,
      minVolumeMinor: true, maxVolumeMinor: true, contractSize: true,
    },
  });

  const byClass = new Map<string, typeof instruments>();
  for (const i of instruments) {
    byClass.set(i.assetClass, [...(byClass.get(i.assetClass) ?? []), i]);
  }

  return (
    <>
      <Hero
        eyebrow="Markets"
        title="Every instrument, with its terms in the open"
        lede="Contract size, minimum trade and tick precision for everything on the platform. No account required to read this page — you should be able to price a decision before you make one."
        actions={<CtaLink href="/pricing" variant="secondary">See spreads and commission</CtaLink>}
      />

      {[...byClass.entries()].map(([assetClass, items]) => (
        <Section
          key={assetClass}
          id={assetClass.toLowerCase()}
          title={assetClass.charAt(0) + assetClass.slice(1).toLowerCase()}
          lede={CLASS_BLURB[assetClass]}
          className="border-b border-line last:border-0"
        >
          <div className="rounded-card border border-line bg-surface shadow-e1 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] min-w-[620px]">
                <thead>
                  <tr className="bg-sunken border-b border-line">
                    <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Symbol</th>
                    <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Name</th>
                    <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Contract size</th>
                    <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Min / max lots</th>
                    <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Decimals</th>
                    <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Typical spread</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id} className="border-b border-line last:border-0 hover:bg-sunken/50">
                      <td className="px-4 py-2.5 font-medium text-ink">{i.symbol}</td>
                      <td className="px-4 py-2.5 text-ink-2">{i.displayName}</td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {Number(i.contractSize).toLocaleString("en-US")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {(Number(i.minVolumeMinor) / 100).toFixed(2)} / {(Number(i.maxVolumeMinor) / 100).toFixed(2)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                        {i.priceScale}
                      </td>
                      <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {spreadBySymbol.get(i.symbol) ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Section>
      ))}

      <Section className="bg-surface border-t border-line">
        <div className="flex flex-col gap-3 max-w-[70ch]">
          <div className="flex items-center gap-2">
            <h2 className="text-[19px] font-semibold text-ink">A note on this list</h2>
          </div>
          <p className="text-[14px] text-ink-2 leading-relaxed">
            Bitcoin, euro/dollar and gold are priced from live market data — gold from PAX Gold (PAXG), which
            is backed one-for-one by troy ounces of London Good Delivery gold. Other instruments are
            indicative. No price here is executable. Full contract specifications — swap
            rates, trading hours per session and the margin requirement at every tier — are published per
            instrument inside the platform.
          </p>
          <CtaLink href="/register" variant="quiet">Open a demo account and try them</CtaLink>
        </div>
      </Section>
    </>
  );
}
