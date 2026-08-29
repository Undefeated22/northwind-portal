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

/* ── each term must actually carry weight ───────────────────────────────── */

// The pair above is extreme enough that removing the drawdown penalty OR
// replacing the whole quality formula with raw return still preserves the
// inversion. These isolate one variable at a time, so a term that stops
// contributing is caught.
const level = {
  returnBps: 4_000, consistencyBps: 6_000, winRateBps: 5_500,
  maxDrawdownBps: 500, tradingDays: 400, followers: 100,
};

// Drawdown enters the score TWICE: through the recovery ratio (return over
// drawdown) and through the outright penalty. Varying drawdown alone moves both,
// so zeroing the penalty still leaves the ratio separating them — which is why
// that mutation escaped a naive pair.
//
// Holding return/drawdown CONSTANT pins recovery, so only the penalty can differ.
// 2,000/500 and 32,000/8,000 are both a ratio of 4.
const pinnedShallow = qualityScore({ ...level, returnBps: 2_000, maxDrawdownBps: 500 });
const pinnedDeep = qualityScore({ ...level, returnBps: 32_000, maxDrawdownBps: 8_000 });
assert.equal(
  recoveryRatioBps(2_000, 500), recoveryRatioBps(32_000, 8_000),
  "the fixtures no longer pin the recovery ratio, so this pair cannot isolate the penalty",
);
assert.ok(
  pinnedDeep < pinnedShallow,
  `at an identical recovery ratio, an 80% drawdown scored ${pinnedDeep} against ${pinnedShallow} for a 5% one — ` +
  "the outright drawdown penalty carries no weight",
);

// Identical but for consistency and win rate: the steadier one must score higher.
const csErratic = qualityScore({ ...level, consistencyBps: 1_000, winRateBps: 3_000 });
const csSteady = qualityScore({ ...level, consistencyBps: 9_000, winRateBps: 7_000 });
assert.ok(
  csSteady > csErratic,
  `consistency and win rate changed the score by nothing (${csSteady} vs ${csErratic}) — the formula is ranking on return alone`,
);

// And return alone must NOT dominate: a high-return, deeply-drawn-down strategy
// must still rank below a modest, csSteady one. This is the marketplace the module
// exists to prevent.
const csFlashy = qualityScore({ ...level, returnBps: 40_000, maxDrawdownBps: 9_500, consistencyBps: 800, winRateBps: 3_000 });
assert.ok(
  csFlashy < csSteady,
  `a 400% return with a 95% drawdown outranked a csSteady strategy (${csFlashy} vs ${csSteady}) — ranking is return-led`,
);

console.log("ok - risk-adjusted ranking inverts raw return; drawdown and consistency each carry weight");
