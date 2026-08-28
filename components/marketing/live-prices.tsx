import { cn } from "@/lib/cn";

type Row = {
  symbol: string;
  bid: number;
  ask: number;
  digits: number;
  spreadPoints: number;
  open: boolean;
};

/**
 * A price strip that says what it is.
 *
 * Marketing sites routinely animate fake tickers to imply liveness. These are
 * simulated and labelled as such — an invented price on a trading site is the
 * kind of small lie that makes every other claim suspect.
 */
export function LivePrices({ rows }: { rows: Row[] }) {
  return (
    <div className="rounded-[10px] border border-line bg-canvas overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] min-w-[560px]">
          <caption className="sr-only">Simulated instrument prices</caption>
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Instrument</th>
              <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Bid</th>
              <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Ask</th>
              <th scope="col" className="text-right label !text-[10px] px-4 py-2.5">Spread</th>
              <th scope="col" className="text-left label !text-[10px] px-4 py-2.5">Session</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.symbol} className="border-b border-line last:border-0">
                <td className="px-4 py-2.5 font-medium text-ink">{r.symbol}</td>
                <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                  {r.bid.toFixed(r.digits)}
                </td>
                <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                  {r.ask.toFixed(r.digits)}
                </td>
                <td className="px-4 py-2.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                  {r.spreadPoints}
                </td>
                <td className="px-4 py-2.5">
                  <span className={cn(
                    "inline-flex items-center gap-1.5 text-[12px]",
                    r.open ? "text-pos" : "text-ink-4",
                  )}>
                    <span className={cn("size-1.5 rounded-full", r.open ? "bg-pos" : "bg-ink-4")} aria-hidden />
                    {r.open ? "Open" : "Closed"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
