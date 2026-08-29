import assert from "node:assert/strict";
import {
  mockMarketDataProvider as md,
  createMockMarketData,
} from "../lib/providers/market-data.js";

/**
 * Quotes must not move with the wall clock.
 *
 * A quote that changes between the server render and hydration is a mismatch on
 * every price on screen, which is why AGENTS.md requires the mock providers to
 * read a fixed epoch rather than Date.now().
 *
 * The previous version of this check called the default provider twice with a
 * 60ms sleep between. That provider is pinned to a constant epoch, so both calls
 * evaluated a pure function of the SAME instant: the assertions compared a value
 * with itself and could not fail. An audit demonstrated it by breaking the
 * minute-quantisation the comment says exists for this, and watching the check
 * still pass. It certified the invariant while blind to its violation.
 *
 * These vary the one input that matters — the clock — and include a case that
 * MUST differ, so a check that can no longer fail is itself caught.
 */

const MINUTE = 60_000;
const base = Date.UTC(2026, 7, 27, 9, 0, 0);
const SYMBOLS = ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD"];

/* ── 1. the same minute must quote identically, whatever the millisecond ─── */

const early = createMockMarketData({ clock: () => base + 100 });
const late = createMockMarketData({ clock: () => base + MINUTE - 100 });

for (const sym of SYMBOLS) {
  const a = await early.getQuote(sym);
  const b = await late.getQuote(sym);
  assert.equal(a.bid.minor, b.bid.minor, `${sym} bid moved within one minute — the clock is reaching the price`);
  assert.equal(a.ask.minor, b.ask.minor, `${sym} ask moved within one minute`);
  assert.equal(a.spreadPoints, b.spreadPoints, `${sym} spread moved within one minute`);
}

/* ── 2. the check must be capable of failing ─────────────────────────────── */

// If a different minute quoted identically too, assertion 1 would be vacuous —
// it would be asserting a constant. At least one symbol has to move.
const muchLater = createMockMarketData({ clock: () => base + 47 * MINUTE });
const moved = await Promise.all(
  SYMBOLS.map(async (s) => (await early.getQuote(s)).bid.minor !== (await muchLater.getQuote(s)).bid.minor),
);
assert.ok(
  moved.some(Boolean),
  "no symbol moved across 47 minutes, so the equality above proves nothing — this check has gone vacuous",
);

/* ── 3. the shipped provider must not read the ambient clock ─────────────── */

// Comparing two DEFAULT providers built milliseconds apart does not catch this:
// under Date.now() they still land in the same minute and quote identically. I
// wrote that version first, tested it against the regression, and it passed.
//
// The default must instead equal a provider pinned explicitly to the declared
// epoch. Under Date.now() the default would quote the current minute, which is
// a different minute from the epoch, and the comparison fails.
const pinned = createMockMarketData({ clock: () => base });
for (const sym of SYMBOLS) {
  assert.equal(
    (await createMockMarketData().getQuote(sym)).bid.minor,
    (await pinned.getQuote(sym)).bid.minor,
    `${sym} from the default provider does not match the fixed epoch — the mock is reading the ambient clock`,
  );
}

/* ── 4. reads stay pure ──────────────────────────────────────────────────── */

for (const sym of SYMBOLS) {
  const x = await md.getQuote(sym);
  const y = await md.getQuote(sym);
  assert.equal(x.bid.minor, y.bid.minor, `${sym} not stable across two reads of one provider`);
}

console.log("ok - quotes follow the clock they are given, not the wall clock, and this check can fail");
