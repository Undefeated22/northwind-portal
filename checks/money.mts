import assert from "node:assert/strict";
import { ASSETS, assetById, formatRail, railMoney } from "../lib/demo/funding.js";
import { mockPaymentProvider } from "../lib/providers/payment.js";

const expect: Record<string, number> = { USDT: 6, USDC: 6, BTC: 8, ETH: 18 };
for (const a of ASSETS) {
  assert.equal(a.decimals, expect[a.id], `${a.id} decimals`);
  assert.ok(a.precision <= a.decimals, `${a.id} display precision exceeds on-chain scale`);
}
const eth = assetById("ETH")!;
assert.equal(railMoney(499_999_999_999_999_999_999n, eth).minor, 499_999_999_999_999_999_999n, "wei precision lost");
assert.equal(formatRail(1_500_000_000_000_000n, eth), "0.0015");
assert.equal(formatRail(500_000_000_000_000_000_000n, eth), "500");
assert.equal(formatRail(800_000n, assetById("USDT")!), "0.8");
assert.equal(formatRail(20_000n, assetById("BTC")!), "0.0002");

const assets = await mockPaymentProvider.getSupportedAssets();
assert.equal(assets.find((a) => a.asset === "ETH")!.decimals, 18, "provider ETH decimals must be 18");
assert.equal(assets.find((a) => a.asset === "USDT")!.decimals, 6, "provider USDT decimals must be 6");
/* ── the scale a Money CARRIES, not just its minor units ─────────────────── */

// railMoney tagging a value with the DISPLAY precision instead of the on-chain
// scale mislabels every wei figure downstream, and nothing here looked at it.
const ethM = railMoney(1n, eth);
assert.equal(ethM.scale, 18, "railMoney tagged an ETH amount with something other than its 18 on-chain decimals");
assert.equal(ethM.currency, "ETH");
const usdtM = railMoney(1n, assetById("USDT")!);
assert.equal(usdtM.scale, 6, "railMoney tagged a USDT amount with something other than 6 decimals");

/* ── display rounds to precision, and never through a float ──────────────── */

// Digits past `precision` must be non-zero, or precision and decimals are
// indistinguishable and dropping the rounding goes unnoticed.
assert.equal(
  formatRail(123_456n, assetById("USDT")!), "0.12",
  "formatRail is no longer rounding to the asset's display precision",
);
// Past 2^53: a float round-trip loses the tail, which is the exact failure the
// function's own comment says it exists to prevent.
assert.equal(
  formatRail(499_999_999_999_999_999_999n, eth), "499.999999",
  "formatRail routed an exact bigint through a float",
);

console.log("ok - money exact at true on-chain scale, tagged with it, and displayed without a float");
