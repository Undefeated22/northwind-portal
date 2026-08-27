import assert from "node:assert/strict";
import { createMockMarketData } from "../lib/providers/market-data.js";

const md = createMockMarketData();

// [24] truncation must be visible, with a resume point
const from = new Date(Date.UTC(2026, 4, 1));
const to = new Date(Date.UTC(2026, 7, 1));
const page = await md.getCandles("EURUSD", "M1", from, to, { limit: 500 });
assert.equal(page.bars.length, 500, "limit not honoured");
assert.equal(page.truncated, true, "silently truncated series reported itself as complete");
assert.ok(page.nextFrom, "no resume point on a truncated series");

const small = await md.getCandles("EURUSD", "H4", new Date(Date.UTC(2026, 7, 1)), new Date(Date.UTC(2026, 7, 2)));
assert.equal(small.truncated, false, "complete series claimed truncation");
assert.equal(small.nextFrom, undefined);

// [25] the feed reports its own state, and unknown symbols arrive as errors
const seen: string[] = [];
let err: Error | undefined;
const stop = md.subscribe(["NOT_A_SYMBOL"], {
  onQuote: () => {},
  onStatus: (s) => seen.push(s),
  onError: (e) => { err = e; },
});
assert.ok(err, "unknown symbol did not surface on onError");
assert.deepEqual(seen, ["closed"], `status trail was ${seen.join(",")}`);
stop();

const trail: string[] = [];
const stop2 = md.subscribe(["EURUSD"], { onQuote: () => {}, onStatus: (s) => trail.push(s) });
assert.equal(trail[0], "live", "feed never reported going live");
stop2();
assert.equal(trail[trail.length - 1], "closed", "teardown never reported closed");
console.log("ok - candle truncation is visible; feed reports live/closed and routes errors");
