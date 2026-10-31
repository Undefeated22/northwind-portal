import assert from "node:assert/strict";
import { floatingFromMarks, markKey, markPosition } from "../lib/trading/mark.js";

/**
 * Mark-to-market. Every equity and free-margin figure is built on this, and the
 * withdrawal, transfer and order checks refuse on its null — so each property
 * below has a case that MUST differ if the rule were broken.
 */

const BTC = { contractSize: 1n, priceScale: 2, volumeScale: 2 };
// 3.10 lots long from 64,462.16; the market is 77,391.00 / 77,409.00.
const long = { netVolumeMinor: 310n, averagePriceMinor: 6_446_216n };
const short = { netVolumeMinor: -310n, averagePriceMinor: 6_446_216n };
const quote = { bidMinor: 7_739_100n, askMinor: 7_740_900n, scale: 2 };

// A long is marked at the BID: (77,391.00 − 64,462.16) × 3.10 = 40,079.40.
assert.equal(markPosition(long, quote, BTC, 2), 4_007_940n);
// ...not the ask (which would credit a spread the client cannot realise).
assert.notEqual(markPosition(long, quote, BTC, 2), 4_013_520n);

// A short is marked at the ASK: (64,462.16 − 77,409.00) × 3.10 = −40,135.20.
assert.equal(markPosition(short, quote, BTC, 2), -4_013_520n);

// Flat is zero whatever the price.
assert.equal(markPosition({ netVolumeMinor: 0n, averagePriceMinor: 1n }, quote, BTC, 2), 0n);

// A quote at the wrong scale is refused, not assumed — 10× is a real mispricing.
assert.equal(markPosition(long, { ...quote, scale: 3 }, BTC, 2), null);

// Truncates toward zero, both directions: a fraction of a cent belongs to no one.
const EUR = { contractSize: 100_000n, priceScale: 5, volumeScale: 2 };
const eur = { netVolumeMinor: 1n, averagePriceMinor: 111_347n }; // 0.01 lot
assert.equal(markPosition(eur, { bidMinor: 111_350n, askMinor: 111_358n, scale: 5 }, EUR, 2), 3n);   // +0.03
assert.equal(markPosition(eur, { bidMinor: 111_344n, askMinor: 111_352n, scale: 5 }, EUR, 2), -3n);  // −0.03

// Floating is the sum when every position is priced...
const marks = new Map([[markKey("a", 310n), 4_007_940n], [markKey("b", -100n), -2_500n]]);
assert.equal(floatingFromMarks([{ id: "a", netVolumeMinor: 310n }, { id: "b", netVolumeMinor: -100n }], marks), 4_005_440n);
// ...and null when ANY is not — an unpriced loss must not count as zero.
assert.equal(floatingFromMarks([{ id: "a", netVolumeMinor: 310n }, { id: "c", netVolumeMinor: 5n }], marks), null);
// A mark taken at one size does not apply to the same position resized since.
assert.equal(floatingFromMarks([{ id: "a", netVolumeMinor: 410n }], marks), null);
// No positions: nothing floating.
assert.equal(floatingFromMarks([], marks), 0n);

console.log("ok - longs mark at the bid, shorts at the ask, truncated; an unpriced or resized position refuses the sum");
