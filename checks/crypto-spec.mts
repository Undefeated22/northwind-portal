import assert from "node:assert/strict";
import { cryptoTerms, isTradableListing, lotSize, tickDigits, type VenueListing } from "../lib/market/crypto-spec.js";

/**
 * The terms a venue listing becomes. The live provider and the instrument sync
 * both derive from this module, so a defect here is a mispricing in both.
 */

const listing = (over: Partial<VenueListing>): VenueListing => ({
  product_id: "SOL-USD", base_currency_id: "SOL", quote_currency_id: "USD", base_name: "Solana",
  price: "95.78", price_increment: "0.01", price_percentage_change_24h: "-0.85",
  status: "online", trading_disabled: false, is_disabled: false, cancel_only: false, view_only: false,
  ...over,
});

// Price decimals come from the venue tick, trailing zeros ignored.
assert.equal(tickDigits("0.01"), 2);
assert.equal(tickDigits("0.00000001"), 8);
assert.equal(tickDigits("0.00010000"), 4);
assert.equal(tickDigits("1"), 0);

// A lot is a power of ten that puts its notional between $1,000 and $10,000 —
// and must differ by coin, or every lot would be one coin regardless of price.
assert.equal(lotSize(77_000), 1);
assert.equal(lotSize(95.78), 100);
assert.equal(lotSize(0.00000471), 1_000_000_000);
for (const p of [0.00000471, 0.31, 1.25, 95.78, 2_248, 77_000]) {
  const notional = p * lotSize(p);
  assert.ok(notional >= 1_000 || lotSize(p) === 1, `lot for ${p} is $${notional}`);
  assert.ok(lotSize(p) === 1 || notional < 10_000, `lot for ${p} is $${notional}`);
}

// The spread is 0.20% of price, and never below one tick.
assert.equal(cryptoTerms(listing({})).spreadPoints, 19); // 9578 points × 0.002
assert.equal(cryptoTerms(listing({ price: "0.00000471", price_increment: "0.00000001" })).spreadPoints, 1);

// Symbol, product and name follow the platform's naming.
const t = cryptoTerms(listing({}));
assert.deepEqual([t.symbol, t.product, t.name, t.digits], ["SOLUSD", "SOL-USD", "Solana / US Dollar", 2]);

// A pegged coin is not a market; neither is anything the venue will not trade.
assert.equal(isTradableListing(listing({})), true);
assert.equal(isTradableListing(listing({ base_currency_id: "USDT" })), false);
assert.equal(isTradableListing(listing({ quote_currency_id: "EUR" })), false);
assert.equal(isTradableListing(listing({ trading_disabled: true })), false);
assert.equal(isTradableListing(listing({ status: "delisted" })), false);
assert.equal(isTradableListing(listing({ base_currency_id: "BAD-ID" })), false);
assert.equal(isTradableListing(listing({ price: "0" })), false);

console.log("ok - crypto listings become instruments at the venue tick, a sized lot and a 0.20% spread; stablecoins are excluded");
