import { assetById, type Asset, type Network } from "@/lib/demo/funding";

/**
 * Withdrawal validation and pricing.
 *
 * Pure functions with no database and no clock, so the same rules run in the
 * form and in the server action — and so they can be tested directly.
 *
 * Every amount is an integer in minor units. The account is denominated in a
 * fiat currency; the payout leaves on a crypto rail, so a rate is involved and
 * it is stated rather than hidden inside a net figure.
 */

/**
 * Simulated reference rates: how many minor units of ACCOUNT currency one whole
 * unit of the asset is worth. Integer arithmetic only — a float here is exactly
 * the bug this codebase exists to avoid.
 */
const RATE_MINOR_PER_UNIT: Record<string, bigint> = {
  USDT: 100n,            // 1.00 USD
  USDC: 100n,            // 1.00 USD
  BTC: 6_500_000n,       // 65,000.00 USD
  ETH: 320_000n,         // 3,200.00 USD
};

export const isStable = (asset: string) => asset === "USDT" || asset === "USDC";

/** Whole units of `asset` for a given amount of account currency, in minor units. */
export function assetAmountMinor(accountMinor: bigint, asset: Asset): bigint {
  const rate = RATE_MINOR_PER_UNIT[asset.id];
  if (!rate) return 0n;
  // accountMinor / rate gives whole units; scale up to the asset's own minor units.
  return (accountMinor * 10n ** BigInt(asset.decimals)) / rate;
}

export const rateMinor = (assetId: string) => RATE_MINOR_PER_UNIT[assetId] ?? 0n;

/**
 * Address shape per network. Deliberately structural, not a checksum — a real
 * implementation validates the checksum and, for some chains, queries the
 * network. Rejecting an obviously wrong address early is still worth doing:
 * a crypto payout is irreversible.
 */
const ADDRESS_PATTERN: Record<string, RegExp> = {
  TRC20: /^T[A-Za-z0-9]{25,40}$/,
  ERC20: /^0x[A-Za-z0-9]{30,48}$/,
  BEP20: /^0x[A-Za-z0-9]{30,48}$/,
  ARBITRUM: /^0x[A-Za-z0-9]{30,48}$/,
  SOLANA: /^[A-Za-z0-9]{32,48}$/,
  BITCOIN: /^(bc1|[13])[A-Za-z0-9]{20,48}$/,
  LIGHTNING: /^(bc1|ln)[A-Za-z0-9]{20,60}$/i,
};

export function validateAddress(address: string, network: string): string | null {
  const trimmed = address.trim();
  if (!trimmed) return "Enter the destination address.";
  const pattern = ADDRESS_PATTERN[network];
  if (pattern && !pattern.test(trimmed)) {
    return `That does not look like a ${network} address. Check the network you selected.`;
  }
  return null;
}

export type Quote = {
  ok: true;
  amountMinor: bigint;
  feeMinor: bigint;
  netMinor: bigint;
  assetGrossMinor: bigint;
  assetNetMinor: bigint;
  arrival: string;
  confirmations: number;
} | {
  ok: false;
  reason: "below-minimum" | "above-balance" | "fee-exceeds-amount" | "invalid";
  message: string;
};

/**
 * Prices a withdrawal. The FEE is charged on top of the amount, so the account
 * is debited amount + fee and the client receives the amount — stating it the
 * other way round is how a payout quietly arrives short.
 */
export function quoteWithdrawal(input: {
  amountMinor: bigint;
  freeMarginMinor: bigint;
  asset: Asset;
  network: Network;
  /** Account-currency minor units per unit of asset, for the network fee. */
}): Quote {
  const { amountMinor, freeMarginMinor, asset, network } = input;

  if (amountMinor <= 0n) {
    return { ok: false, reason: "invalid", message: "Enter an amount greater than zero." };
  }

  // The rail's minimum is denominated in the asset; convert it to account currency.
  const rate = rateMinor(asset.id);
  const minAccountMinor = (network.minWithdrawalMinor * rate) / 10n ** BigInt(asset.decimals);
  if (amountMinor < minAccountMinor) {
    return {
      ok: false,
      reason: "below-minimum",
      message: `The minimum on ${network.label} is ${formatAccount(minAccountMinor)}.`,
    };
  }

  const feeMinor = (network.feeFlatMinor * rate) / 10n ** BigInt(asset.decimals);
  const totalDebit = amountMinor + feeMinor;

  if (totalDebit > freeMarginMinor) {
    return {
      ok: false,
      reason: "above-balance",
      message:
        `That plus the ${formatAccount(feeMinor)} network fee is more than your free margin ` +
        `of ${formatAccount(freeMarginMinor)}.`,
    };
  }

  return {
    ok: true,
    amountMinor,
    feeMinor,
    netMinor: amountMinor,
    assetGrossMinor: assetAmountMinor(totalDebit, asset),
    assetNetMinor: assetAmountMinor(amountMinor, asset),
    arrival: network.arrival,
    confirmations: network.confirmations,
  };
}

/** Account-currency formatting, from minor units, without a float round-trip. */
export function formatAccount(minor: bigint, currency = "USD"): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const digits = abs.toString().padStart(3, "0");
  const whole = BigInt(digits.slice(0, -2)).toLocaleString("en-US");
  return `${negative ? "-" : ""}${whole}.${digits.slice(-2)} ${currency}`;
}

export const assetFor = (id: string) => assetById(id);
