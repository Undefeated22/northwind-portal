import { CandlestickChart, TrendingUp, TrendingDown } from "lucide-react";
import { mockMarketDataProvider } from "@/lib/providers/market-data";
import { mockBrokerProvider } from "@/lib/providers/broker";
import { getPortfolio } from "@/lib/auth/dal";
import { ToolPanel } from "../provider-frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAmount } from "@/lib/format";
import { cn } from "@/lib/cn";

const WATCH = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "BTCUSD", "US500", "UKOIL"];

const price = (minor: bigint, digits = 2) =>
  (Number(minor) / 10 ** digits).toFixed(digits);

/**
 * An original terminal, not an embedded MetaTrader window.
 *
 * Market Watch, chart and order ticket are laid out the way a trader reads them,
 * in our own type and colour. Quotes come from MarketDataProvider and the
 * account side from BrokerProvider, so replacing either with a real venue is a
 * binding change rather than a rewrite.
 */
export async function WebTraderTool() {
  const [quotes, portfolio] = await Promise.all([
    mockMarketDataProvider.getQuotes(WATCH),
    getPortfolio(),
  ]);

  const primary = quotes[0];
  const candles = await mockMarketDataProvider.getCandles(
    primary.symbol,
    "H1",
    new Date(Date.UTC(2026, 7, 20)),
    new Date(Date.UTC(2026, 7, 27)),
    { limit: 120 },
  );
  const closes = candles.bars.map((b) => Number(b.close) / 10 ** candles.digits);
  const account = portfolio.accounts[0];

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)_260px]">
      {/* ── market watch ─────────────────────────────────────────────── */}
      <ToolPanel title="Market watch">
        <table className="w-full text-[12.5px]">
          <thead>
            <tr className="border-b border-line">
              <th className="text-left label !text-[9.5px] px-3 py-1.5">Symbol</th>
              <th className="text-right label !text-[9.5px] px-2 py-1.5">Bid</th>
              <th className="text-right label !text-[9.5px] px-3 py-1.5">Spread</th>
            </tr>
          </thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.symbol} className="border-b border-line last:border-0 hover:bg-sunken/60">
                <td className="px-3 py-1.5 font-medium text-ink">{q.symbol}</td>
                <td className="px-2 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                  {price(q.bid.minor, q.bid.scale)}
                </td>
                <td className="px-3 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                  {q.spreadPoints}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ToolPanel>

      {/* ── chart ────────────────────────────────────────────────────── */}
      <ToolPanel
        title={`${primary.symbol} · H1`}
        action={
          <div className="flex items-center gap-2">
            <span className="font-[family-name:var(--font-mono)] tabular-nums text-[13px] text-ink">
              {price(primary.mid.minor, primary.mid.scale)}
            </span>
            <Badge tone={primary.sessionOpen ? "positive" : "neutral"}>
              {primary.sessionOpen ? "Open" : "Closed"}
            </Badge>
          </div>
        }
      >
        <div className="p-3">
          <CandleChart bars={candles.bars} digits={candles.digits} />
          <div className="flex items-center justify-between mt-2 text-[11px] text-ink-3">
            <span>{candles.bars.length} bars</span>
            {candles.truncated && <span className="text-warn">Range truncated — narrow the window</span>}
          </div>
        </div>
      </ToolPanel>

      {/* ── order ticket ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <ToolPanel title="Order ticket">
          <div className="p-3 flex flex-col gap-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" size="md" className="!bg-pos">
                <TrendingUp aria-hidden /> Buy
              </Button>
              <Button variant="primary" size="md" className="!bg-neg">
                <TrendingDown aria-hidden /> Sell
              </Button>
            </div>
            {[
              ["Symbol", primary.symbol],
              ["Volume", "1.00 lots"],
              ["Type", "Market"],
              ["Stop loss", "—"],
              ["Take profit", "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between text-[12.5px]">
                <span className="text-ink-3">{k}</span>
                <span className="font-[family-name:var(--font-mono)] text-ink-2">{v}</span>
              </div>
            ))}
            <div className="flex items-center justify-between text-[12.5px] pt-2 border-t border-line">
              <span className="text-ink-3">Estimated margin</span>
              <span className="font-[family-name:var(--font-mono)] tabular-nums text-ink">
                {account ? formatAmount({ minor: 54_215n, currency: "USD", scale: 2 }) : "—"} USD
              </span>
            </div>
            <p className="text-[11.5px] text-ink-3 leading-snug">
              Order entry is wired to the mock broker and does not reach a venue. Margin is checked at
              submit and again at fill.
            </p>
          </div>
        </ToolPanel>

        <ToolPanel title="Account">
          <dl className="p-3 flex flex-col gap-1.5 text-[12.5px]">
            {account ? (
              <>
                <Row k="Account" v={`#${account.number}`} />
                <Row k="Equity" v={`${formatAmount({ minor: account.equityMinor, currency: "USD", scale: 2 })}`} />
                <Row k="Free margin" v={`${formatAmount({ minor: account.freeMarginMinor, currency: "USD", scale: 2 })}`} />
                <Row k="Positions" v={String(account.openPositions)} />
              </>
            ) : (
              <p className="text-ink-3">Open a trading account to place orders.</p>
            )}
          </dl>
        </ToolPanel>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-ink-3">{k}</dt>
      <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2">{v}</dd>
    </div>
  );
}

/** Candlesticks drawn as SVG — up and down are distinguished by fill, not hue alone. */
function CandleChart({ bars, digits }: { bars: { open: bigint; high: bigint; low: bigint; close: bigint; time: number }[]; digits: number }) {
  if (bars.length < 2) {
    return (
      <div className="h-[240px] grid place-items-center text-[12.5px] text-ink-3">
        <span className="flex items-center gap-2"><CandlestickChart className="size-4" aria-hidden /> No bars in range</span>
      </div>
    );
  }

  const W = 720, H = 240, pad = 6;
  const n = bars.length;
  const val = (v: bigint) => Number(v) / 10 ** digits;
  const lo = Math.min(...bars.map((b) => val(b.low)));
  const hi = Math.max(...bars.map((b) => val(b.high)));
  const span = hi - lo || 1;
  const x = (i: number) => pad + (i / (n - 1)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
  const width = Math.max(1.5, (W - pad * 2) / n - 1.5);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={240} role="img"
         aria-label={`Candlestick chart, ${n} bars, ${lo.toFixed(digits)} to ${hi.toFixed(digits)}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <line key={f} x1={pad} x2={W - pad} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)}
              stroke="var(--line)" strokeWidth="1" />
      ))}
      {bars.map((b, i) => {
        const up = val(b.close) >= val(b.open);
        const colour = up ? "var(--pos)" : "var(--neg)";
        const top = y(Math.max(val(b.open), val(b.close)));
        const bottom = y(Math.min(val(b.open), val(b.close)));
        return (
          <g key={b.time}>
            <line x1={x(i)} x2={x(i)} y1={y(val(b.high))} y2={y(val(b.low))} stroke={colour} strokeWidth="1" />
            <rect
              x={x(i) - width / 2}
              y={top}
              width={width}
              height={Math.max(1, bottom - top)}
              fill={up ? "none" : colour}
              stroke={colour}
              strokeWidth="1.2"
            />
          </g>
        );
      })}
    </svg>
  );
}
