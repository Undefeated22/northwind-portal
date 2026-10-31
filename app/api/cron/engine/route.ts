import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { maybeRunEngine } from "@/lib/trading/engine-run";

/**
 * Runs one pass of the order engine.
 *
 * Called by the Vercel cron (daily — the Hobby plan's limit), by the scheduled
 * GitHub workflow (every five minutes), and by any other scheduler holding the
 * secret. The live price stream also runs the engine on its own ticks, so while
 * anyone is watching prices orders are checked every few seconds.
 *
 * `CRON_SECRET` is required: Vercel sends it as a bearer token on its own cron
 * calls. Without the variable set the endpoint refuses everything — an open
 * endpoint would let anyone drive executions on demand.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  // Length-independent comparison, so the check does not leak the secret's size.
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(request: Request) {
  if (!authorised(request)) return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  const started = Date.now();
  const report = await maybeRunEngine(true);
  return NextResponse.json({ ok: true, ms: Date.now() - started, ...report });
}
