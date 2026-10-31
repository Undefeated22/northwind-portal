import assert from "node:assert/strict";
import {
  notionalMinor, marginRequiredMinor, validateVolume, validateProtection, lots,
} from "../lib/trading/margin.js";
import { applyFill, realisedPnlMinor } from "../lib/trading/position.js";

/** 1.00 lot EURUSD at 1.08432, 1:200, USD account. */
const eurusd = {
  volumeMinor: 100n, volumeScale: 2,
  contractSize: 100_000n,
  priceMinor: 108_432n, priceScale: 5,
  leverage: 200, accountScale: 2,
};

// 1 lot = 100,000 EUR at 1.08432 = 108,432.00 USD notional.
assert.equal(notionalMinor(eurusd), 10_843_200n, "notional for one standard FX lot is wrong");
// 108,432.00 / 200 = 542.16 USD.
assert.equal(marginRequiredMinor(eurusd), 54_216n, "margin for one standard FX lot is wrong");

// Margin scales linearly with size and inversely with leverage.
assert.equal(marginRequiredMinor({ ...eurusd, volumeMinor: 200n }), 108_432n, "double size did not double margin");
assert.equal(marginRequiredMinor({ ...eurusd, leverage: 100 }), 108_432n, "half leverage did not double margin");

// A minimum-size order must not truncate to zero on the way through the scales.
const tiny = marginRequiredMinor({ ...eurusd, volumeMinor: 1n });
assert.ok(tiny > 0n, "0.01 lots rounded away to zero margin — free leverage");
assert.equal(tiny, 543n, `0.01 lots should need 5.43 USD, got ${tiny}`);

// Rounding is AWAY from zero: the book is never short a cent.
// 0.01 lots at 1:333 is 5.43... -> must round up, never down.
const odd = marginRequiredMinor({ ...eurusd, volumeMinor: 1n, leverage: 333 });
assert.equal(odd, 326n, `expected 3.26 USD rounded up, got ${odd}`);

// Gold: 100 oz per lot, price scale 2. 1 lot at 2418.00 = 241,800.00 USD.
const gold = {
  volumeMinor: 100n, volumeScale: 2, contractSize: 100n,
  priceMinor: 241_800n, priceScale: 2, leverage: 200, accountScale: 2,
};
assert.equal(notionalMinor(gold), 24_180_000n, "gold notional is wrong");
assert.equal(marginRequiredMinor(gold), 120_900n, "gold margin is wrong");

// 2^53 + 1 is the smallest integer a float64 cannot hold: it rounds to 2^53.
// If any step of this went through a Number, the odd digit disappears.
const beyondFloat = marginRequiredMinor({
  volumeMinor: 1n, volumeScale: 0,
  contractSize: 1n,
  priceMinor: 9_007_199_254_740_993n, priceScale: 0,
  leverage: 1, accountScale: 0,
});
assert.equal(
  beyondFloat, 9_007_199_254_740_993n,
  `a value past 2^53 lost its last digit — a float is in the path (got ${beyondFloat})`,
);

// A more ordinary large book: 100 lots at 9.99999, unleveraged.
assert.equal(
  marginRequiredMinor({ ...eurusd, volumeMinor: 10_000n, priceMinor: 999_999n, leverage: 1 }),
  9_999_990_000n,
  "large notional is wrong",
);

// Leverage must be real.
assert.throws(() => marginRequiredMinor({ ...eurusd, leverage: 0 }), /leverage/, "zero leverage did not throw");

/* ── venue size rules ────────────────────────────────────────────────────── */

const rule = { minVolumeMinor: 1n, maxVolumeMinor: 10_000n, stepVolumeMinor: 1n, volumeScale: 2 };
assert.equal(validateVolume(100n, rule), null, "a valid size was refused");
assert.match(validateVolume(0n, rule) ?? "", /greater than zero/);
assert.match(validateVolume(-5n, rule) ?? "", /greater than zero/, "a negative size was accepted");
assert.match(validateVolume(10_001n, rule) ?? "", /Maximum/);
const stepped = { ...rule, minVolumeMinor: 10n, stepVolumeMinor: 10n };
assert.match(validateVolume(5n, stepped) ?? "", /Minimum/);
assert.match(validateVolume(15n, stepped) ?? "", /multiple of 0.10/, "an off-step size was accepted");
assert.equal(validateVolume(20n, stepped), null);

assert.equal(lots(150n, 2), "1.50");
assert.equal(lots(1n, 2), "0.01");
assert.equal(lots(10_000n, 2), "100.00");

/* ── protective orders ───────────────────────────────────────────────────── */

const entry = 108_432n;
// A buy is protected BELOW and takes profit ABOVE.
assert.equal(validateProtection("BUY", entry, 108_000n, 109_000n), null, "a correct buy bracket was refused");
assert.match(validateProtection("BUY", entry, 109_000n, null) ?? "", /below the entry/, "a buy stop above entry was accepted — it would fill instantly");
assert.match(validateProtection("BUY", entry, null, 108_000n) ?? "", /above the entry/);
// A sell is the mirror.
assert.equal(validateProtection("SELL", entry, 109_000n, 108_000n), null, "a correct sell bracket was refused");
assert.match(validateProtection("SELL", entry, 108_000n, null) ?? "", /above the entry/, "a sell stop below entry was accepted");
assert.match(validateProtection("SELL", entry, null, 109_000n) ?? "", /below the entry/);
// Equal to entry is not a bracket.
assert.ok(validateProtection("BUY", entry, entry, null), "a stop exactly at entry was accepted");
assert.match(validateProtection("BUY", entry, -1n, null) ?? "", /positive price/);

console.log("ok - margin is exact and rounds toward the book; sizes and brackets fail closed");

/* ── position netting ────────────────────────────────────────────────────── */

const inst = { contractSize: 100_000n, priceScale: 5, volumeScale: 2 };
const LEV = 200, AS = 2;
const open = (side: "BUY" | "SELL", vol: bigint, px: bigint) => ({ side, volumeMinor: vol, priceMinor: px });

// Opening from flat.
const o1 = applyFill(null, open("BUY", 100n, 108_000n), inst, LEV, AS);
assert.equal(o1.position?.netVolumeMinor, 100n, "a buy from flat did not go long");
assert.equal(o1.position?.averagePriceMinor, 108_000n);
assert.equal(o1.realisedPnlMinor, 0n, "opening a position realised something");
assert.equal(o1.marginMinor, 54_000n, "margin on the opened position is wrong");

// A sell from flat goes short (negative), not long.
assert.equal(applyFill(null, open("SELL", 100n, 108_000n), inst, LEV, AS).position?.netVolumeMinor, -100n);

// Adding to a long: volume-weighted average, nothing realised.
const o2 = applyFill({ netVolumeMinor: 100n, averagePriceMinor: 108_000n }, open("BUY", 100n, 110_000n), inst, LEV, AS);
assert.equal(o2.position?.netVolumeMinor, 200n);
assert.equal(o2.position?.averagePriceMinor, 109_000n, "averaging up is wrong");
assert.equal(o2.realisedPnlMinor, 0n, "adding to a position realised P&L");

// Weighting must respect size, not just count: 1 lot at 108000 + 3 at 112000 -> 111000.
const o3 = applyFill({ netVolumeMinor: 100n, averagePriceMinor: 108_000n }, open("BUY", 300n, 112_000n), inst, LEV, AS);
assert.equal(o3.position?.averagePriceMinor, 111_000n, "the average ignored relative size");

// Closing a long in full realises the move. 1 lot, +0.02000 -> 100000 * 0.02 = 2000.00
const o4 = applyFill({ netVolumeMinor: 100n, averagePriceMinor: 108_000n }, open("SELL", 100n, 110_000n), inst, LEV, AS);
assert.equal(o4.position, null, "a full close left a position open");
assert.equal(o4.realisedPnlMinor, 200_000n, "profit on closing a long is wrong");
assert.equal(o4.marginMinor, 0n, "a closed position still holds margin");

// A short profits when price FALLS.
const o5 = applyFill({ netVolumeMinor: -100n, averagePriceMinor: 110_000n }, open("BUY", 100n, 108_000n), inst, LEV, AS);
assert.equal(o5.realisedPnlMinor, 200_000n, "a short did not profit from a fall");
// ...and loses when it rises.
const o6 = applyFill({ netVolumeMinor: -100n, averagePriceMinor: 108_000n }, open("BUY", 100n, 110_000n), inst, LEV, AS);
assert.equal(o6.realisedPnlMinor, -200_000n, "a losing short did not report a loss");

// Partial close keeps the ORIGINAL entry on the remainder.
const o7 = applyFill({ netVolumeMinor: 200n, averagePriceMinor: 108_000n }, open("SELL", 100n, 110_000n), inst, LEV, AS);
assert.equal(o7.position?.netVolumeMinor, 100n);
assert.equal(o7.position?.averagePriceMinor, 108_000n, "a partial close rewrote the cost basis of untraded volume");
assert.equal(o7.realisedPnlMinor, 200_000n, "partial close realised the wrong amount");
assert.equal(o7.reversed, false);

// Crossing through flat: realise only the closed part, reopen the rest at the fill.
const o8 = applyFill({ netVolumeMinor: 100n, averagePriceMinor: 108_000n }, open("SELL", 300n, 110_000n), inst, LEV, AS);
assert.equal(o8.position?.netVolumeMinor, -200n, "the reversal did not leave the excess short");
assert.equal(o8.position?.averagePriceMinor, 110_000n, "the reversed position kept the old entry price");
assert.equal(o8.realisedPnlMinor, 200_000n, "a reversal realised more than the volume that actually closed");
assert.equal(o8.reversed, true);
assert.equal(o8.marginMinor, 110_000n, "margin on the reversed position is wrong");

// A round trip at the same price realises nothing.
assert.equal(
  applyFill({ netVolumeMinor: 100n, averagePriceMinor: 108_000n }, open("SELL", 100n, 108_000n), inst, LEV, AS).realisedPnlMinor,
  0n, "a flat round trip invented P&L",
);

// Realised P&L truncates toward zero rather than rounding in the client's favour.
const dust = applyFill({ netVolumeMinor: 1n, averagePriceMinor: 108_000n }, open("SELL", 1n, 108_001n), inst, LEV, AS);
assert.equal(dust.realisedPnlMinor, 1n, `sub-cent profit should truncate to 1, got ${dust.realisedPnlMinor}`);
const dustLoss = applyFill({ netVolumeMinor: 1n, averagePriceMinor: 108_001n }, open("SELL", 1n, 108_000n), inst, LEV, AS);
assert.equal(dustLoss.realisedPnlMinor, -1n, "a sub-cent loss did not round toward zero symmetrically");

console.log("ok - netting: averages weight by size, partial closes keep their basis, reversals realise only what closed");

/* ── the book and the feed must not drift ────────────────────────────────── */
{
  const { readFileSync } = await import("node:fs");
  const seed = readFileSync(new URL("../prisma/seed.ts", import.meta.url), "utf8");

  // Instruments used to be a second hand-written table. US500 drifted to
  // priceScale 2 / contractSize 10 against a feed quoting 1 digit and a contract
  // size of 1, so the ticket estimated margin ten times over before the server
  // refused the order on the mismatch.
  assert.ok(
    /mockMarketDataProvider\.getInstruments\(\)/.test(seed),
    "the seed no longer derives instruments from the market data feed — the two tables can drift again",
  );
  assert.ok(
    /priceScale: f\.digits/.test(seed) && /contractSize: BigInt\(f\.contractSize\)/.test(seed),
    "the seed does not take priceScale and contractSize from the feed",
  );
  assert.ok(
    !/\["US500", "US 500 Index"/.test(seed),
    "a hand-written instrument table is back in the seed",
  );

  console.log("ok - instruments are derived from the feed, so scale and contract size cannot drift");
}

/* ── a reversal is new exposure, not a reduction ─────────────────────────── */
{
  // Selling 3 lots against a 1-lot long leaves a 2-lot SHORT. The margin that
  // position needs is real, and a gate keyed on the fill's side alone called
  // this a reduction and skipped the test entirely.
  const inst2 = { contractSize: 100_000n, priceScale: 5, volumeScale: 2 };
  const long1 = { netVolumeMinor: 100n, averagePriceMinor: 108_000n };

  const reduce = applyFill(long1, { side: "SELL", volumeMinor: 50n, priceMinor: 108_000n }, inst2, 200, 2);
  const reverse = applyFill(long1, { side: "SELL", volumeMinor: 300n, priceMinor: 108_000n }, inst2, 200, 2);
  const currentMargin = 54_000n; // the 1-lot long

  // Genuine reduction: needs less margin than it already holds, so it frees some.
  assert.ok(reduce.marginMinor - currentMargin < 0n, "halving a position did not free margin");

  // Reversal: ends up SHORT two lots, needing MORE margin than the long it replaced.
  assert.equal(reverse.position?.netVolumeMinor, -200n, "the reversal did not leave a two-lot short");
  const additional = reverse.marginMinor - currentMargin;
  assert.ok(
    additional > 0n,
    `a reversal must demand additional margin, got ${additional} — a side-based gate would skip the check here`,
  );
  assert.equal(additional, 54_000n, `expected 540.00 more margin for the reversal, got ${additional}`);

  // The action must gate on the resulting position, not on the fill's direction.
  const { readFileSync } = await import("node:fs");
  const act = readFileSync(new URL("../lib/trading/actions.ts", import.meta.url), "utf8");
  assert.ok(
    /additionalMargin > freeMargin/.test(act),
    "the order action no longer gates on the resulting position's margin requirement",
  );
  assert.ok(
    !/increasesExposure/.test(act),
    "the side-based exposure heuristic is back: a reversal will skip the free-margin check",
  );

  console.log("ok - a reversal faces the margin its new side needs, not the side it came from");
}

/* ── an open position is marked, not zeroed ──────────────────────────────── */
{
  // After a PARTIAL close the remainder keeps its original entry, so it carries
  // real unrealised P&L. Writing zero there invented or destroyed exactly that
  // much free margin. These pin the sign: a long gains when price rises, a
  // short when it falls. An inverted argument would flip every open position.
  const inst3 = { contractSize: 100_000n, priceScale: 5, volumeScale: 2 };

  // Long 1 lot from 1.08000, now 1.08500 -> +50 pips at 10.00/pip = +500.00
  assert.equal(
    realisedPnlMinor(108_000n, 108_500n, 100n, true, inst3, 2), 50_000n,
    "a long in profit did not mark positive",
  );
  // Same long, price fallen -> negative.
  assert.equal(
    realisedPnlMinor(108_000n, 107_500n, 100n, true, inst3, 2), -50_000n,
    "a long in loss did not mark negative",
  );
  // Short 1 lot from 1.08000, price RISEN -> loss.
  assert.equal(
    realisedPnlMinor(108_000n, 108_500n, 100n, false, inst3, 2), -50_000n,
    "a short did not lose when the price rose — the longward flag is inverted",
  );
  // Short with price fallen -> profit.
  assert.equal(
    realisedPnlMinor(108_000n, 107_500n, 100n, false, inst3, 2), 50_000n,
    "a short did not profit when the price fell",
  );
  // Marked at its own entry, an untouched position carries nothing.
  assert.equal(realisedPnlMinor(108_000n, 108_000n, 100n, true, inst3, 2), 0n);

  // The fill writer must pass the sign from the position, not a constant. Every
  // fill — a client order or an engine execution — is persisted by
  // lib/trading/execute.ts, so that is where the property lives.
  const { readFileSync } = await import("node:fs");
  const act = readFileSync(new URL("../lib/trading/execute.ts", import.meta.url), "utf8");
  // Zeroing is correct for a CLOSE — a closed position holds nothing. It is
  // wrong for a position that stays open, so only the closing write may do it.
  const zeroWrites = [...act.matchAll(/unrealisedPnlMinor:\s*0n/g)];
  assert.equal(zeroWrites.length, 1, `expected exactly one zeroing write (the close), found ${zeroWrites.length}`);
  const around = act.slice(Math.max(0, zeroWrites[0].index - 160), zeroWrites[0].index + 160);
  assert.ok(
    /closedAt/.test(around),
    "unrealised P&L is zeroed on a write that does not close the position",
  );
  assert.ok(
    /netVolumeMinor > 0n,\s*\n\s*instrument,/.test(act),
    "the longward flag is no longer derived from the position's own direction",
  );

  console.log("ok - a marked position keeps its sign: longs gain on a rise, shorts on a fall");
}
