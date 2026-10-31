import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { getFeedSettings, readTicks, FEED_LIMITS } from "@/lib/market/feed";
import { maybeRunEngine } from "@/lib/trading/engine-run";

/**
 * Server-Sent Events for the live chart.
 *
 * SSE rather than WebSockets: this is one-way, it survives a proxy that only
 * speaks HTTP, and the browser reconnects on its own. A socket would be the
 * answer if the client ever needed to send.
 *
 * Every frame is generated server-side from the bound MarketDataProvider. When
 * that provider is swapped for a licensed feed, this route does not change.
 */

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // Authenticated like any other read. An open price stream is a free market
  // data redistribution endpoint, which is exactly what a licence forbids.
  try {
    await requireSession();
  } catch {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  const settings = await getFeedSettings();
  if (!settings.streaming) {
    return NextResponse.json({ error: "Streaming is switched off." }, { status: 409 });
  }

  const symbols = (await db.instrument.findMany({
    where: { isActive: true },
    orderBy: { symbol: "asc" },
    select: { symbol: true },
  })).map((i) => i.symbol);

  if (!symbols.length) {
    return NextResponse.json({ error: "No instruments are tradable." }, { status: 409 });
  }

  // Clamped here, not only where it is written: a setting row edited directly in
  // the database must not be able to make every client poll in a tight loop.
  const period = Math.min(
    Math.max(settings.refreshMs, FEED_LIMITS.refreshMs.min),
    FEED_LIMITS.refreshMs.max,
  );

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      // Tell the browser how long to wait before reconnecting, so a dropped
      // connection does not become a reconnect storm.
      controller.enqueue(encoder.encode(`retry: ${period * 2}\n\n`));
      send("settings", { refreshMs: period, timeframe: settings.timeframe, bars: settings.bars });
      send("ticks", await readTicks(symbols, settings, Date.now()));

      timer = setInterval(async () => {
        // While anyone watches prices, the order engine runs alongside the
        // feed (throttled per instance). Never awaited: a slow pass must not
        // delay the tick, and its failure must not end the stream.
        maybeRunEngine()?.catch(() => {});
        try {
          send("ticks", await readTicks(symbols, settings, Date.now()));
        } catch {
          // A feed failure closes the stream rather than emitting a stale or
          // invented frame. The client shows the last price with its age.
          clearInterval(timer);
          try { controller.close(); } catch { /* already closed */ }
        }
      }, period);

      // The abort signal is the only reliable end: a browser that navigates away
      // never sends anything, and an interval left running is a leak per tab.
      request.signal.addEventListener("abort", () => {
        clearInterval(timer);
        try { controller.close(); } catch { /* already closed */ }
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Proxies that buffer would defeat the point of streaming.
      "X-Accel-Buffering": "no",
    },
  });
}
