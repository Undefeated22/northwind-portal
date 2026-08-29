import assert from "node:assert/strict";
import { quoteWithdrawal, validateAddress, assetAmountMinor, formatAccount } from "../lib/funding/withdrawal.js";
import { assetById } from "../lib/demo/funding.js";

const usdt = assetById("USDT")!;
const trc20 = usdt.networks.find((n) => n.id === "TRC20")!;
const btc = assetById("BTC")!;
const bitcoin = btc.networks.find((n) => n.id === "BITCOIN")!;

const USD = (major: number) => BigInt(Math.round(major * 100));

// ── the fee is charged ON TOP, so the client receives the amount ─────────
const q = quoteWithdrawal({ amountMinor: USD(500), freeMarginMinor: USD(10_000), asset: usdt, network: trc20 });
assert.ok(q.ok);
assert.equal(q.amountMinor, USD(500), "the client should receive the amount they typed");
assert.equal(q.feeMinor, USD(1), "TRC20 fee is 1 USDT at 1.00");
// netMinor is what actually reaches the client. It was the one quote field with
// no assertion on it, and mutation testing changed it to `amountMinor - feeMinor`
// — the exact "payout arrives short" inversion the comment below names — without
// this file noticing.
assert.equal(
  q.netMinor, USD(500),
  "netMinor is what the client receives: the fee is charged on top, never taken out of the payout",
);
// The debit is amount + fee. Getting this backwards is how a payout arrives short.
assert.equal(q.amountMinor + q.feeMinor, USD(501));

// ── free margin is the ceiling, INCLUDING the fee ────────────────────────
const exact = quoteWithdrawal({ amountMinor: USD(999), freeMarginMinor: USD(1000), asset: usdt, network: trc20 });
assert.ok(exact.ok, "999 + 1 fee should fit inside 1000");
const over = quoteWithdrawal({ amountMinor: USD(1000), freeMarginMinor: USD(1000), asset: usdt, network: trc20 });
assert.ok(!over.ok && over.reason === "above-balance", "the fee must not be allowed to push past free margin");

// ── the rail minimum is enforced, converted into account currency ─────────
const tiny = quoteWithdrawal({ amountMinor: USD(5), freeMarginMinor: USD(10_000), asset: usdt, network: trc20 });
assert.ok(!tiny.ok && tiny.reason === "below-minimum");

assert.ok(!quoteWithdrawal({ amountMinor: 0n, freeMarginMinor: USD(100), asset: usdt, network: trc20 }).ok);
assert.ok(!quoteWithdrawal({ amountMinor: -USD(50), freeMarginMinor: USD(100), asset: usdt, network: trc20 }).ok);

// ── non-stable conversion stays integral ─────────────────────────────────
// 65,000.00 USD at 65,000/BTC is exactly 1 BTC = 1e8 satoshi.
assert.equal(assetAmountMinor(USD(65_000), btc), 100_000_000n, "1 BTC should be 1e8 satoshi");
assert.equal(assetAmountMinor(USD(32_500), btc), 50_000_000n);

const big = quoteWithdrawal({ amountMinor: USD(65_000), freeMarginMinor: USD(100_000), asset: btc, network: bitcoin });
assert.ok(big.ok);
assert.equal(big.assetNetMinor, 100_000_000n);

// ── address shape is checked per network ─────────────────────────────────
assert.equal(validateAddress("TDEMOe058a87f7854017b17e5c3a168d02", "TRC20"), null);
assert.ok(validateAddress("0xabc123abc123abc123abc123abc123abc1", "TRC20"), "an ERC20 address must fail TRC20");
assert.ok(validateAddress("", "TRC20"), "an empty address must be rejected");
assert.equal(validateAddress("0xDEMO0faf91b9495cc7ceb240e22587271931c1d4", "ARBITRUM"), null);

// ── formatting never goes through a float ────────────────────────────────
assert.equal(formatAccount(USD(1234.5)), "1,234.50 USD");
assert.equal(formatAccount(0n), "0.00 USD");
assert.equal(formatAccount(5n), "0.05 USD");

console.log("ok - withdrawal: fee charged on top, free margin is the ceiling, minimums and address shapes enforced");
