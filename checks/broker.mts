import assert from "node:assert/strict";
import { createMockBroker } from "../lib/providers/broker.js";
import { mockMarketDataProvider as real } from "../lib/providers/market-data.js";
import { secretRef } from "../lib/providers/secret-ref.js";

/**
 * Market wrapper whose EURUSD price we control, so resting orders can be made
 * marketable all at once -- the exact scenario finding [19] describes.
 */
let eurBid = 1.00000;
const market: any = {
  ...real,
  async getQuote(sym: string) {
    const q = await real.getQuote(sym);
    if (sym !== "EURUSD") return q;
    return { ...q, bid: { ...q.bid, minor: BigInt(Math.round(eurBid * 1e5)) },
                   ask: { ...q.ask, minor: BigInt(Math.round(eurBid * 1e5)) } };
  },
  async getQuotes(syms: string[]) {
    return Promise.all(syms.map((s) => market.getQuote(s)));
  },
};

async function main() {
  const bk = createMockBroker({ marketData: market, userId: "u" });
  const P = { userId: "u" };
  const acc = (await bk.listAccounts("u"))[0];
  assert.doesNotThrow(() => secretRef(acc.credentialRef!), "credentialRef is not a valid SecretRef");

  const free0 = (await bk.getBalance(P, acc.id)).freeMargin.minor;

  // Rest three buy limits at 0.90 while the market sits at 1.00 -- not marketable.
  const ids: string[] = [];
  for (let i = 0; i < 5; i++) {
    const o = await bk.placeOrder(P, {
      accountId: acc.id, symbol: "EURUSD", side: "buy", type: "limit",
      volume: 100, price: { minor: 90000n, currency: "USD", scale: 5 },
    });
    ids.push(o.id);
    assert.equal(o.status, "pending", `order ${i} should have rested, got ${o.status}`);
  }

  // Market collapses: all three become marketable in a single settle().
  eurBid = 0.85;
  await bk.listPositions(P, acc.id); // triggers settle

  const all = (await bk.listOrders(P, { accountId: acc.id, limit: 500 } as any)).items;
  const finals = ids.map((id) => all.find((o: any) => o.id === id)!);
  const filled = finals.filter((o: any) => o.status === "filled").length;
  const rejected = finals.filter((o: any) => o.status === "rejected");

  assert.ok(filled < 5, `all ${filled} resting orders filled -- margin not re-checked at fill`);
  assert.ok(rejected.some((o: any) => o.rejectCode === "insufficient_margin"),
    `expected an insufficient_margin rejection, got ${JSON.stringify(finals.map((o: any) => [o.status, o.rejectCode]))}`);

  console.log(`ok - of 5 resting orders sized at free margin, ${filled} filled and ${rejected.length} rejected at fill (free0=${free0})`);
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
