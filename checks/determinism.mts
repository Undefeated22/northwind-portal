import assert from "node:assert/strict";
import { mockMarketDataProvider as md } from "../lib/providers/market-data.js";

const a = await md.getQuote("BTCUSD");
await new Promise((r) => setTimeout(r, 60));
const b = await md.getQuote("BTCUSD");
assert.equal(a.bid.minor, b.bid.minor, `BTCUSD bid drifted across 60ms: ${a.bid.minor} -> ${b.bid.minor}`);

for (const sym of ["BTCUSD", "ETHUSD", "XAUUSD", "EURUSD"]) {
  const x = await md.getQuote(sym);
  const y = await md.getQuote(sym);
  assert.equal(x.bid.minor, y.bid.minor, `${sym} not stable across calls`);
}
console.log("ok - quotes stable across wall-clock time");
