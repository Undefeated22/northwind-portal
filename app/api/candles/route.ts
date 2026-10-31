import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { marketData } from "@/lib/providers/live-market-data";
import { currentMinute } from "@/lib/market/clock";
import { getFeedSettings, FEED_LIMITS } from "@/lib/market/feed";

/**
 * Candles for one instrument and timeframe.
 *
 * Exists so a client can change symbol or timeframe without a full page
 * navigation. The symbol is checked against the instrument table rather than
 * passed through to the provider: the feed quotes more symbols than the book
 * offers, and a chart for something nobody can trade is a chart nobody should
 * be shown.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireSession();
  } catch {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const url = new URL(request.url);
  const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
  const timeframe = url.searchParams.get("timeframe") ?? "";

  const instrument = await db.instrument.findUnique({
    where: { symbol },
    select: { symbol: true, isActive: true, priceScale: true },
  });
  if (!instrument?.isActive) {
    return NextResponse.json({ error: "That instrument is not on the book." }, { status: 404 });
  }

  const allowed = FEED_LIMITS.timeframes as readonly string[];
  if (!allowed.includes(timeframe)) {
    return NextResponse.json({ error: "Unsupported timeframe." }, { status: 400 });
  }

  // The window comes from the back office, not the query string: a client
  // asking for 50,000 bars is a denial of service with a friendly face.
  const settings = await getFeedSettings();
  const bars = Math.min(Math.max(settings.bars, FEED_LIMITS.bars.min), FEED_LIMITS.bars.max);

  // Span scales with the timeframe, or a D1 request over one week returns five
  // candles and draws nothing.
  const MINUTES: Record<string, number> = { M5: 5, M15: 15, H1: 60, H4: 240, D1: 1440 };
  const spanMs = bars * (MINUTES[timeframe] ?? 60) * 60_000;
  const to = currentMinute();
  const from = new Date(to.getTime() - spanMs);

  try {
    const candles = await marketData.getCandles(
      instrument.symbol, timeframe as never, from, to, { limit: bars },
    );
    return NextResponse.json({
      symbol: instrument.symbol,
      timeframe,
      digits: candles.digits,
      truncated: candles.truncated,
      // Strings: BigInt does not survive JSON.
      bars: candles.bars.map((b) => ({
        t: b.time,
        o: b.open.toString(),
        h: b.high.toString(),
        l: b.low.toString(),
        c: b.close.toString(),
      })),
    });
  } catch {
    // A feed failure is reported as one. Returning an empty series would draw
    // an empty chart that looks like a quiet market.
    return NextResponse.json({ error: "The price feed did not answer." }, { status: 502 });
  }
}
