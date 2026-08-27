/** Crypto-only rails, per the build decision. Every figure here is simulated. */

import type { Money } from "@/lib/format";

export type Network = {
  id: string;
  label: string;
  /** what the user actually needs to know before choosing */
  arrival: string;
  confirmations: number;
  /* Amounts are exact minor-unit integers at the asset's `decimals`.
     Never author money as a float — 0.1 + 0.2 is not 0.3, and a rail table is
     the last place that should be discovered. */
  feeFlatMinor: bigint;
  minDepositMinor: bigint;
  maxDepositMinor: bigint;
  minWithdrawalMinor: bigint;
};

export type Asset = {
  id: "USDT" | "USDC" | "BTC" | "ETH";
  name: string;
  networks: Network[];
  /**
   * True minor-unit exponent for the asset on-chain — USDT/USDC are 6-decimal
   * tokens, BTC is 8 (satoshis), ETH is 18 (wei). Every `Money` on this asset
   * uses this scale.
   */
  decimals: number;
  /** Display rounding only. Deliberately NOT the same thing as `decimals`. */
  precision: number;
};

export const ASSETS: Asset[] = [
  {
    id: "USDT", name: "Tether", decimals: 6, precision: 2,
    networks: [
      { id: "TRC20", label: "Tron (TRC20)", arrival: "~2 minutes", confirmations: 20,
        feeFlatMinor: 1_000000n, minDepositMinor: 20_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 20_000000n },
      { id: "ERC20", label: "Ethereum (ERC20)", arrival: "~6 minutes", confirmations: 12,
        feeFlatMinor: 9_000000n, minDepositMinor: 50_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 50_000000n },
      { id: "BEP20", label: "BNB Chain (BEP20)", arrival: "~1 minute", confirmations: 15,
        feeFlatMinor: 800_000n, minDepositMinor: 20_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 20_000000n },
    ],
  },
  {
    id: "USDC", name: "USD Coin", decimals: 6, precision: 2,
    networks: [
      { id: "ERC20", label: "Ethereum (ERC20)", arrival: "~6 minutes", confirmations: 12,
        feeFlatMinor: 9_000000n, minDepositMinor: 50_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 50_000000n },
      { id: "ARBITRUM", label: "Arbitrum One", arrival: "~1 minute", confirmations: 20,
        feeFlatMinor: 500_000n, minDepositMinor: 20_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 20_000000n },
      { id: "SOLANA", label: "Solana", arrival: "under a minute", confirmations: 32,
        feeFlatMinor: 300_000n, minDepositMinor: 20_000000n, maxDepositMinor: 200_000_000000n, minWithdrawalMinor: 20_000000n },
    ],
  },
  {
    id: "BTC", name: "Bitcoin", decimals: 8, precision: 8,
    networks: [
      { id: "BITCOIN", label: "Bitcoin", arrival: "~30 minutes", confirmations: 2,
        feeFlatMinor: 20_000n, minDepositMinor: 50_000n, maxDepositMinor: 1_000_000_000n, minWithdrawalMinor: 100_000n },
      { id: "LIGHTNING", label: "Lightning", arrival: "instant", confirmations: 0,
        feeFlatMinor: 0n, minDepositMinor: 5_000n, maxDepositMinor: 10_000_000n, minWithdrawalMinor: 10_000n },
    ],
  },
  {
    id: "ETH", name: "Ethereum", decimals: 18, precision: 6,
    networks: [
      { id: "ERC20", label: "Ethereum", arrival: "~6 minutes", confirmations: 12,
        feeFlatMinor: 1_500_000_000_000_000n, minDepositMinor: 10_000_000_000_000_000n,
        maxDepositMinor: 500_000_000_000_000_000_000n, minWithdrawalMinor: 20_000_000_000_000_000n },
      { id: "ARBITRUM", label: "Arbitrum One", arrival: "~1 minute", confirmations: 20,
        feeFlatMinor: 100_000_000_000_000n, minDepositMinor: 5_000_000_000_000_000n,
        maxDepositMinor: 500_000_000_000_000_000_000n, minWithdrawalMinor: 10_000_000_000_000_000n },
    ],
  },
];

export const assetById = (id: string) => ASSETS.find((a) => a.id === id);

/** Wrap a rail amount as Money at the asset's true on-chain scale. */
export const railMoney = (minor: bigint, asset: Asset): Money => ({
  minor, currency: asset.id, scale: asset.decimals,
});

/**
 * Format a rail amount for display, rounded to `precision`.
 * Done with string maths on the bigint — an 18-decimal wei value does not
 * survive a trip through a JS number.
 */
export function formatRail(minor: bigint, asset: Asset): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const digits = abs.toString().padStart(asset.decimals + 1, "0");
  const cut = digits.length - asset.decimals;
  const whole = BigInt(digits.slice(0, cut)).toLocaleString("en-US");
  const frac = digits.slice(cut).slice(0, asset.precision).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/**
 * Deterministic placeholder addresses. Clearly not real — the prefix is fixed
 * and the checksum is wrong by construction, so one can never be mistaken for a
 * live deposit address.
 */
export function demoAddress(asset: string, network: string) {
  const seed = [...`${asset}${network}`].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const chars = "0123456789abcdef";
  let body = "";
  // `>>>` and `& 15`, not `>>` and `% 16`: seed routinely exceeds 2^31, and a
  // signed shift there yields a negative index, which reads back as undefined
  // and concatenates the literal string "undefined" into the address.
  for (let i = 0; i < 38; i++) body += chars[((seed >>> (i % 24)) ^ (i * 7)) & 15];
  const prefix = network === "TRC20" ? "TDEMO" : network === "BITCOIN" || network === "LIGHTNING" ? "bc1demo" : "0xDEMO";
  const address = `${prefix}${body}`.slice(0, network.startsWith("TRC") ? 34 : 42);
  // Fail loudly rather than rendering a malformed address into a QR code.
  if (!/^(TDEMO|0xDEMO|bc1demo)[0-9a-f]+$/.test(address)) {
    throw new Error(`demoAddress produced a malformed address for ${asset}/${network}: ${address}`);
  }
  return address;
}
