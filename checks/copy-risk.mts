import assert from "node:assert/strict";
import { qualityScore, recoveryRatioBps, riskBand, drawdownWarning } from "../lib/copy/risk.js";

// The reference's actual numbers: a spectacular return on a near-wiped account.
const reckless = { returnBps: 8_229_040, maxDrawdownBps: 9_927, consistencyBps: 1_100, winRateBps: 3_200 };
// A dull strategy that kept its capital.
const steady   = { returnBps: 4_200,     maxDrawdownBps: 620,   consistencyBps: 8_100, winRateBps: 6_400 };

// Ranked on raw return, the reckless one wins by four orders of magnitude.
assert.ok(reckless.returnBps > steady.returnBps * 1000);

// Ranked on quality, it must lose. This inversion is the entire redesign.
assert.ok(
  qualityScore(steady) > qualityScore(reckless),
  `quality ranking failed to invert: steady=${qualityScore(steady)} reckless=${qualityScore(reckless)}`,
);

// Recovery ratio: return per unit of drawdown
assert.equal(recoveryRatioBps(4_200, 620), Math.round((4200 / 620) * 10_000));
assert.equal(recoveryRatioBps(1_000, 0), 100_000, "zero drawdown should not divide by zero");
assert.equal(recoveryRatioBps(0, 0), 0);

// Bands
assert.equal(riskBand(0), "low");
assert.equal(riskBand(24), "low");
assert.equal(riskBand(25), "moderate");
assert.equal(riskBand(49), "moderate");
assert.equal(riskBand(50), "high");
assert.equal(riskBand(74), "high");
assert.equal(riskBand(75), "extreme");
assert.equal(riskBand(100), "extreme");

// A deep drawdown must produce a sentence, not a silent number
assert.match(drawdownWarning(9_927)!, /near-total loss/);
assert.match(drawdownWarning(6_000)!, /over half its capital/);
assert.match(drawdownWarning(3_500)!, /Peak-to-trough/);
assert.equal(drawdownWarning(620), null, "a shallow drawdown should not cry wolf");

// Quality is bounded, so no strategy can score its way out of a wipeout
assert.ok(qualityScore({ returnBps: 99_999_999, maxDrawdownBps: 10_000, consistencyBps: 10_000, winRateBps: 10_000 }) <= 100);
assert.ok(qualityScore({ returnBps: 0, maxDrawdownBps: 0, consistencyBps: 0, winRateBps: 0 }) >= 0);

console.log("ok - risk-adjusted ranking inverts raw return; deep drawdowns always speak");
