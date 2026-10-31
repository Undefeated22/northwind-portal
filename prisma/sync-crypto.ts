import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import { cryptoTerms, isTradableListing, type VenueListing } from "../lib/market/crypto-spec";

/**
 * Sync the crypto catalogue with the venue.
 *
 *   DATABASE_URL=<unpooled> npx tsx prisma/sync-crypto.ts            # dry run
 *   DATABASE_URL=<unpooled> npx tsx prisma/sync-crypto.ts --apply
 *
 * Every USD-quoted coin Coinbase trades becomes an Instrument row, on the terms
 * lib/market/crypto-spec.ts derives — the same module the live provider prices
 * them with, so the database and the quote cannot disagree about a scale.
 *
 * - New coins are created active.
 * - A coin the venue no longer lists is DEACTIVATED, never deleted: orders and
 *   positions reference the row, and the history must survive.
 * - An existing row's scales are never rewritten. Open positions are denominated
 *   in them; a mismatch with the venue is reported for a human to resolve.
 */

const PRODUCTS = "https://api.coinbase.com/api/v3/brokerage/market/products?product_type=SPOT";
const apply = process.argv.includes("--apply");

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const res = await fetch(PRODUCTS, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`venue answered ${res.status}`);
  const { products } = (await res.json()) as { products: VenueListing[] };
  const listed = new Map(products.filter(isTradableListing).map((l) => [cryptoTerms(l).symbol, cryptoTerms(l)]));

  const existing = await db.instrument.findMany({
    select: { symbol: true, assetClass: true, priceScale: true, isActive: true },
  });
  const bySymbol = new Map(existing.map((i) => [i.symbol, i]));

  const create = [...listed.values()].filter((t) => !bySymbol.has(t.symbol));
  const delisted = existing.filter((i) => i.assetClass === "CRYPTO" && i.isActive && !listed.has(i.symbol));
  const relisted = existing.filter((i) => i.assetClass === "CRYPTO" && !i.isActive && listed.has(i.symbol));
  const mismatched = existing.filter((i) => {
    const t = listed.get(i.symbol);
    return t && t.digits !== i.priceScale;
  });

  console.log(`venue lists ${listed.size} tradable coins; database has ${existing.length} instruments`);
  console.log(`create ${create.length}, deactivate ${delisted.length}, reactivate ${relisted.length}`);
  if (delisted.length) console.log(`  deactivate: ${delisted.map((i) => i.symbol).join(", ")}`);
  for (const i of mismatched) {
    console.log(`  SCALE MISMATCH ${i.symbol}: database ${i.priceScale}, venue ${listed.get(i.symbol)!.digits} — not changed`);
  }

  if (!apply) {
    console.log("dry run — pass --apply to write");
    return;
  }

  await db.$transaction([
    db.instrument.createMany({
      data: create.map((t) => ({
        symbol: t.symbol,
        displayName: t.name,
        assetClass: "CRYPTO" as const,
        baseCurrency: t.base,
        quoteCurrency: "USD",
        priceScale: t.digits,
        volumeScale: 2,
        contractSize: BigInt(t.contractSize),
        // 0.01 to 100 lots, in steps of 0.01 — minor units at volumeScale 2.
        minVolumeMinor: 1n,
        maxVolumeMinor: 10_000n,
        stepVolumeMinor: 1n,
        isActive: true,
      })),
      skipDuplicates: true,
    }),
    db.instrument.updateMany({ where: { symbol: { in: delisted.map((i) => i.symbol) } }, data: { isActive: false } }),
    db.instrument.updateMany({ where: { symbol: { in: relisted.map((i) => i.symbol) } }, data: { isActive: true } }),
  ]);
  console.log("applied");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
