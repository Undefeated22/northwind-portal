import assert from "node:assert/strict";
import {
  executionPrice, expiryOf, isExpired, marginLevelBps, orderTriggered, protectionHit, stopOutPlan,
} from "../lib/trading/engine.js";

/**
 * The order engine's decisions. Each rule has a case either side of its line,
 * so flipping a comparison, swapping bid and ask, or reversing the stop-out
 * order fails here.
 */

const q = { bidMinor: 10_000n, askMinor: 10_020n }; // bid 100.00 / ask 100.20

// Buys execute at the ask, sells at the bid.
assert.equal(executionPrice("BUY", q), 10_020n);
assert.equal(executionPrice("SELL", q), 10_000n);

// LIMIT BUY: fills once the ASK is at or below the limit.
assert.equal(orderTriggered("LIMIT", "BUY", 10_020n, q), true);   // touch
assert.equal(orderTriggered("LIMIT", "BUY", 10_019n, q), false);  // ask still above
assert.equal(orderTriggered("LIMIT", "BUY", 10_005n, q), false);  // the BID is below — irrelevant to a buy
// LIMIT SELL: fills once the BID is at or above the limit.
assert.equal(orderTriggered("LIMIT", "SELL", 10_000n, q), true);
assert.equal(orderTriggered("LIMIT", "SELL", 10_001n, q), false);
assert.equal(orderTriggered("LIMIT", "SELL", 10_015n, q), false);  // the ASK is above — irrelevant to a sell
// STOP BUY: fires once the ASK reaches the stop or higher.
assert.equal(orderTriggered("STOP", "BUY", 10_020n, q), true);
assert.equal(orderTriggered("STOP", "BUY", 10_021n, q), false);
// STOP SELL: fires once the BID falls to the stop or lower.
assert.equal(orderTriggered("STOP", "SELL", 10_000n, q), true);
assert.equal(orderTriggered("STOP", "SELL", 9_999n, q), false);

// A long's protection is judged on the BID (it closes by selling).
assert.equal(protectionHit(100n, 10_000n, null, q), "STOP_LOSS");
assert.equal(protectionHit(100n, 9_999n, null, q), null);
assert.equal(protectionHit(100n, 10_010n, null, q), "STOP_LOSS");     // ask 100.20 is above; bid is below the stop
assert.equal(protectionHit(100n, null, 10_000n, q), "TAKE_PROFIT");
assert.equal(protectionHit(100n, null, 10_010n, q), null);             // ask has reached it, bid has not
// A short's protection is judged on the ASK (it closes by buying).
assert.equal(protectionHit(-100n, 10_020n, null, q), "STOP_LOSS");
assert.equal(protectionHit(-100n, 10_021n, null, q), null);
assert.equal(protectionHit(-100n, null, 10_020n, q), "TAKE_PROFIT");
assert.equal(protectionHit(-100n, null, 10_010n, q), null);             // bid has reached it, ask has not
// Both through at once: the stop loss wins.
assert.equal(protectionHit(100n, 10_050n, 9_950n, q), "STOP_LOSS");
assert.equal(protectionHit(0n, 10_050n, 9_950n, q), null);

// Margin level in basis points; none when nothing is held.
assert.equal(marginLevelBps(500n, 1_000n), 5_000n);
assert.equal(marginLevelBps(-100n, 1_000n), -1_000n);
assert.equal(marginLevelBps(500n, 0n), null);

// Stop-out: balance 1,000, positions holding 1,600 margin, equity 700 → 43.75%.
const book = [
  { id: "small-loss", marginMinor: 800n, markMinor: -100n },
  { id: "big-loss", marginMinor: 400n, markMinor: -250n },
  { id: "winner", marginMinor: 400n, markMinor: 50n },
];
// Closes the LARGEST loss first, then stops once back above 50%: after
// "big-loss", used = 1,200 and equity is still 700 → 58.3%.
assert.deepEqual(stopOutPlan(1_000n, book), ["big-loss"]);
// Deep enough under water, it keeps going in loss order.
assert.deepEqual(stopOutPlan(400n, book), ["big-loss", "small-loss", "winner"]);
// At or above the level, nothing closes.
assert.deepEqual(stopOutPlan(1_500n, book), []);

// Expiry: DAY lapses at the next 21:00 UTC rollover; GTC never, unless dated.
const morning = new Date("2026-11-02T08:00:00Z");
const evening = new Date("2026-11-02T22:00:00Z");
assert.equal(expiryOf("DAY", morning, null)?.toISOString(), "2026-11-02T21:00:00.000Z");
assert.equal(expiryOf("DAY", evening, null)?.toISOString(), "2026-11-03T21:00:00.000Z");
assert.equal(expiryOf("GTC", morning, null), null);
assert.equal(isExpired("DAY", morning, null, new Date("2026-11-02T20:59:59Z")), false);
assert.equal(isExpired("DAY", morning, null, new Date("2026-11-02T21:00:00Z")), true);
assert.equal(isExpired("GTC", morning, new Date("2026-11-05T00:00:00Z"), new Date("2026-11-06T00:00:00Z")), true);

console.log("ok - limits and stops trigger on the side they trade, protection on the closing side, stop-out closes worst first and stops at 50%");
