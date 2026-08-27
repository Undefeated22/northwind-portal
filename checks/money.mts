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
console.log("ok - money exact at true on-chain scale");
