import { CandlestickChart } from "lucide-react";
import { mockMarketDataProvider } from "@/lib/providers/market-data";
import { db } from "@/lib/db";
import { getPortfolio, requireUser } from "@/lib/auth/dal";
import { ToolPanel } from "../provider-frame";
import { OrderTicket, type TicketInstrument, type TicketAccount } from "./order-ticket";
import { ChartStudies } from "./chart-studies";
import { LiveQuotes, StreamStatus } from "./live-quotes";
import { sma, ema, levelPosition } from "@/lib/trading/studies";
import { CHART_BARS } from "@/lib/trading/chart-window";
import { Badge } from "@/components/ui/badge";
import { formatAmount } from "@/lib/format";

/**
 * Market watch is derived from the instruments this broker actually offers, not
 * a hardcoded list. It previously quoted GBPUSD and USDJPY, neither of which is
 * an Instrument — so a client read a live bid and spread for a symbol the order
 * ticket would not offer and the server would refuse.
 *
 * EURUSD leads when present because it anchors the chart; the rest follow in
 * symbol order.
 */
function watchOrder(symbols: string[]): string[] {
  const rest = symbols.filter((s) => s !== "EURUSD").sort();
  return symbols.includes("EURUSD") ? ["EURUSD", ...rest] : rest;
}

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
  // The book first: everything else on this screen is scoped to what it holds.
  const tradable = await db.instrument.findMany({
    where: { isActive: true },
    orderBy: { symbol: "asc" },
    select: {
      symbol: true, priceScale: true, volumeScale: true, contractSize: true,
      minVolumeMinor: true, maxVolumeMinor: true, stepVolumeMinor: true, quoteCurrency: true,
    },
  });

  const user = await requireUser();
  const [quotes, portfolio] = await Promise.all([
    mockMarketDataProvider.getQuotes(watchOrder(tradable.map((i) => i.symbol))),
    getPortfolio(),
  ]);

  // The watch list is derived from the book now, so it can legitimately be
  // empty — an unseeded database, or every instrument deactivated.
  const primary = quotes[0];
  if (!primary) {
    return (
      <ToolPanel title="Market watch">
        <p className="p-4 text-[13px] text-ink-3">
          No instruments are available to quote. The book is empty.
        </p>
      </ToolPanel>
    );
  }
  const candles = await mockMarketDataProvider.getCandles(
    primary.symbol,
    "H1",
    new Date(Date.UTC(2026, 7, 20)),
    new Date(Date.UTC(2026, 7, 27)),
    { limit: CHART_BARS },
  );
  const account = portfolio.accounts[0];

  // Overlays this client saved for the charted instrument, and nobody else's.
  const chartedInstrument = tradable.find((i) => i.symbol === primary.symbol);
  const studyRows = chartedInstrument
    ? await db.chartStudy.findMany({
        // The client's own overlays AND the house defaults, which have no owner.
        where: {
          instrument: { symbol: primary.symbol },
          OR: [{ userId: user.id }, { userId: null }],
        },
        // House defaults first, so the client's own drawings paint on top of
        // them. The nulls option is required: a plain ASC puts NULL LAST in
        // Postgres, which is exactly the rows that ARE the house defaults, so
        // the ordering came out inverted and the comment was wrong.
        orderBy: [{ userId: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
        select: { id: true, kind: true, period: true, priceMinor: true, colorSlot: true, label: true, userId: true },
      })
    : [];

  const priceText = (minor: bigint, scale: number) => {
    const d = 10n ** BigInt(scale);
    return `${minor / d}.${(minor % d).toString().padStart(scale, "0")}`;
  };
  const studies = studyRows.map((r) => ({
    id: r.id,
    kind: r.kind as "SMA" | "EMA" | "LEVEL",
    period: r.period,
    priceText: r.priceMinor !== null ? priceText(r.priceMinor, candles.digits) : null,
    colorSlot: r.colorSlot,
    label: r.label,
    house: r.userId === null,
  }));
  // BigInt cannot cross into the SVG helper as-is; the overlay maths runs here.
  const overlays = studyRows.map((r) => ({
    id: r.id,
    kind: r.kind as "SMA" | "EMA" | "LEVEL",
    period: r.period,
    priceMinor: r.priceMinor,
    colorSlot: r.colorSlot,
  }));

  // BigInt and the account rows are reshaped into strings here: this data
  // crosses into a client component, and the ticket re-does the margin
  // arithmetic in integers on the far side.
  const tradableQuotes = new Map(quotes.map((q) => [q.symbol, q]));
  const ticketInstruments: TicketInstrument[] = tradable
    .filter((i) => tradableQuotes.has(i.symbol))
    .map((i) => {
      const q = tradableQuotes.get(i.symbol)!;
      return {
        symbol: i.symbol,
        priceScale: i.priceScale,
        volumeScale: i.volumeScale,
        contractSize: i.contractSize.toString(),
        minVolumeMinor: i.minVolumeMinor.toString(),
        maxVolumeMinor: i.maxVolumeMinor.toString(),
        stepVolumeMinor: i.stepVolumeMinor.toString(),
        quoteCurrency: i.quoteCurrency,
        askMinor: q.ask.minor.toString(),
        bidMinor: q.bid.minor.toString(),
      };
    });
  const ticketAccounts: TicketAccount[] = portfolio.accounts
    .filter((a) => a.status === "ACTIVE")
    .map((a) => ({
      id: a.id,
      number: a.number,
      nickname: a.nickname,
      kind: a.kind,
      currency: a.currency,
      scale: a.scale,
      leverage: a.leverage,
      freeMarginMinor: a.freeMarginMinor.toString(),
    }));

  return (
    <div className="grid gap-3 lg:grid-cols-[260px_minmax(0,1fr)_260px]">
      {/* ── market watch ─────────────────────────────────────────────── */}
      <ToolPanel title="Market watch" action={<Badge tone="demo">Simulated feed</Badge>}>
        <LiveQuotes
          initial={quotes.map((q) => ({
            symbol: q.symbol,
            bidMinor: q.bid.minor.toString(),
            askMinor: q.ask.minor.toString(),
            scale: q.bid.scale ?? 5,
            spreadPoints: q.spreadPoints,
            at: 0,
          }))}
        >
          {(ticks, status) => (
            <>
              <div className="px-3 pt-2">
                <StreamStatus status={status} at={ticks[0]?.at} />
              </div>
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr className="border-b border-line">
                    <th className="text-left label !text-[9.5px] px-3 py-1.5">Symbol</th>
                    <th className="text-right label !text-[9.5px] px-2 py-1.5">Bid</th>
                    <th className="text-right label !text-[9.5px] px-3 py-1.5">Spread</th>
                  </tr>
                </thead>
                <tbody>
                  {ticks.map((t) => (
                    <tr key={t.symbol} className="border-b border-line last:border-0 hover:bg-sunken/60">
                      <td className="px-3 py-1.5 font-medium text-ink">{t.symbol}</td>
                      <td className="px-2 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {price(BigInt(t.bidMinor), t.scale)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-3">
                        {t.spreadPoints}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </LiveQuotes>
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
          <CandleChart bars={candles.bars} digits={candles.digits} overlays={overlays} />
          <div className="mt-2">
            <ChartStudies
              symbol={primary.symbol}
              priceScale={candles.digits}
              studies={studies}
            />
          </div>
          <div className="flex items-center justify-between mt-2 text-[11px] text-ink-3">
            <span>{candles.bars.length} bars</span>
            {candles.truncated && <span className="text-warn">Range truncated — narrow the window</span>}
          </div>
        </div>
      </ToolPanel>

      {/* ── order ticket ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        <ToolPanel title="Order ticket">
          <OrderTicket instruments={ticketInstruments} accounts={ticketAccounts} />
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
type Overlay = {
  id: string;
  kind: "SMA" | "EMA" | "LEVEL";
  period: number | null;
  priceMinor: bigint | null;
  colorSlot: number;
};

function CandleChart({ bars, digits, overlays = [] }: {
  bars: { open: bigint; high: bigint; low: bigint; close: bigint; time: number }[];
  digits: number;
  overlays?: Overlay[];
}) {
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
      {/* Overlays sit UNDER the candles: a moving average drawn on top hides the
          bar it is meant to describe. */}
      {overlays.map((o) => {
        if (o.kind === "LEVEL") {
          if (o.priceMinor === null) return null;
          // Off-scale levels are omitted, not clamped — a line pinned to the top
          // edge reads as a level at the high, which it is not.
          const pos = levelPosition(o.priceMinor, BigInt(Math.round(lo * 10 ** digits)), BigInt(Math.round(hi * 10 ** digits)));
          if (pos === null) return null;
          const yy = pad + (1 - pos) * (H - pad * 2);
          return (
            <g key={o.id}>
              <line
                x1={pad} x2={W - pad} y1={yy} y2={yy}
                stroke={`var(--cat-${o.colorSlot})`} strokeWidth="1.2" strokeDasharray="5 3"
              />
              <text x={W - pad - 2} y={yy - 3} textAnchor="end" fontSize="10" fill={`var(--cat-${o.colorSlot})`}>
                {val(o.priceMinor).toFixed(digits)}
              </text>
            </g>
          );
        }
        const period = o.period ?? 20;
        const series = o.kind === "SMA" ? sma(bars.map((b) => b.close), period) : ema(bars.map((b) => b.close), period);
        const points = series
          .map((v, i) => (v === null ? null : `${x(i)},${y(val(v))}`))
          .filter(Boolean)
          .join(" ");
        if (!points) return null;
        return (
          <polyline
            key={o.id} points={points} fill="none"
            stroke={`var(--cat-${o.colorSlot})`} strokeWidth="1.4" strokeLinejoin="round"
          />
        );
      })}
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
