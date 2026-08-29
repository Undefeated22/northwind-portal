import assert from "node:assert/strict";
import { sma, ema, parseLevel, levelPosition } from "../lib/trading/studies.js";

/**
 * Chart overlays. Hand-computed expectations, not a second implementation:
 * an average whose "expected" value is produced by the same loop under test
 * proves only that the loop is deterministic.
 */

/* ── simple moving average ───────────────────────────────────────────────── */

const closes = [10n, 20n, 30n, 40n, 50n];

// Nothing is drawn until there are enough bars. Averaging a short window and
// plotting it anyway makes the first points a different indicator.
assert.deepEqual(sma(closes, 3), [null, null, 20n, 30n, 40n], "the 3-bar SMA is wrong");
assert.deepEqual(sma(closes, 1), closes, "a 1-bar SMA must be the series itself");
assert.deepEqual(sma(closes, 5), [null, null, null, null, 30n]);
// A period longer than the series draws nothing at all.
assert.deepEqual(sma(closes, 6), [null, null, null, null, null], "an SMA longer than the series drew a value");
assert.deepEqual(sma([], 3), []);
assert.throws(() => sma(closes, 0), /positive/, "a zero period did not throw");
assert.throws(() => sma(closes, -1), /positive/);

// The window must SLIDE, not accumulate: a running total that never drops the
// oldest bar grows without bound and still returns numbers.
const rising = [100n, 200n, 300n, 400n, 500n, 600n];
assert.deepEqual(
  sma(rising, 2), [null, 150n, 250n, 350n, 450n, 550n],
  "the SMA window is not dropping its oldest bar",
);

// Integer division truncates, and must do so consistently rather than drifting.
assert.deepEqual(sma([1n, 2n, 2n], 3), [null, null, 1n], "5/3 should truncate to 1");

/* ── exponential moving average ──────────────────────────────────────────── */

// Seeded with the SMA of the first `period` bars, then prev + (close-prev)*2/(p+1).
// By hand, period 3 over [10,20,30,40,50]: seed = 20 at index 2.
//   i=3: 20 + (40-20)*2/4 = 20 + 10 = 30
//   i=4: 30 + (50-30)*2/4 = 30 + 10 = 40
assert.deepEqual(ema(closes, 3), [null, null, 20n, 30n, 40n], "the 3-bar EMA is wrong");
assert.deepEqual(ema(closes, 6), [null, null, null, null, null], "an EMA longer than the series drew a value");
assert.throws(() => ema(closes, 0), /positive/);

// An EMA must react faster than an SMA of the same period. On a step up, the
// EMA has to sit strictly above.
const step = [10n, 10n, 10n, 10n, 100n, 100n, 100n];
const s = sma(step, 3), e = ema(step, 3);
assert.ok(
  (e[5] as bigint) > (s[5] as bigint),
  `the EMA (${e[5]}) is not reacting faster than the SMA (${s[5]}) — the smoothing factor is wrong`,
);

// A flat series must produce a flat average, with no drift from the integer
// arithmetic. This is the property a float would quietly break.
const flat = Array.from({ length: 40 }, () => 108_432n);
assert.ok(ema(flat, 9).slice(8).every((v) => v === 108_432n), "the EMA drifted on a flat series");
assert.ok(sma(flat, 9).slice(8).every((v) => v === 108_432n), "the SMA drifted on a flat series");

/* ── a level the client typed ────────────────────────────────────────────── */

assert.equal(parseLevel("1.08432", 5), 108_432n);
assert.equal(parseLevel("2418.00", 2), 241_800n);
assert.equal(parseLevel("1", 5), 100_000n, "a whole number lost its scale");
assert.equal(parseLevel(".5", 1), 5n);
// More precision than the instrument quotes is refused, not truncated: silently
// dropping a digit places the line somewhere the client did not ask for.
assert.equal(parseLevel("1.084321", 5), null, "a level finer than the instrument's scale was accepted");
for (const bad of ["", ".", "abc", "1.2.3", "-5", "1,5"]) {
  assert.equal(parseLevel(bad, 5), null, `parseLevel accepted ${JSON.stringify(bad)}`);
}

/* ── where the line is drawn ─────────────────────────────────────────────── */

assert.equal(levelPosition(150n, 100n, 200n), 0.5);
assert.equal(levelPosition(100n, 100n, 200n), 0);
assert.equal(levelPosition(200n, 100n, 200n), 1);
// Off-scale is not clamped: a line pinned to the top edge reads as a level at
// the high, which it is not.
assert.equal(levelPosition(250n, 100n, 200n), null, "an off-scale level was clamped to the edge instead of hidden");
assert.equal(levelPosition(50n, 100n, 200n), null);
// A degenerate range cannot be divided by.
assert.equal(levelPosition(100n, 100n, 100n), null, "a flat range did not guard its division");

/* ── past 2^53, where a float loses the tail ─────────────────────────────── */

// The flat-series case above uses six-digit values, so a Number() slipped into
// the divide survives it. ETH quotes at 18 decimals, and these are chosen so a
// double cannot represent them exactly.
const wei = 1_000_000_000_000_000_003n;
const bigFlat = [wei, wei, wei, wei, wei, wei];
// Round-trip, not a comparison against a literal: the literal is parsed as a
// float too, so both sides round the same way and the guard always passed.
assert.notEqual(
  BigInt(Number(wei)), wei,
  "this fixture survives a float round-trip, so it cannot detect a float in the path",
);
assert.deepEqual(
  sma(bigFlat, 3).slice(2), [wei, wei, wei, wei],
  "the SMA lost digits at 18-decimal scale — an integer path has become a float",
);
assert.deepEqual(
  ema(bigFlat, 3).slice(2), [wei, wei, wei, wei],
  "the EMA lost digits at 18-decimal scale — an integer path has become a float",
);
// A rising series at that scale must still average exactly.
const a = 1_000_000_000_000_000_001n, b = 1_000_000_000_000_000_003n, c = 1_000_000_000_000_000_005n;
assert.equal(sma([a, b, c], 3)[2], b, "the SMA of three 18-decimal values is not their exact mean");

console.log("ok - SMA slides, EMA reacts faster, neither drifts even past 2^53, levels refuse extra precision and hide off-scale");
