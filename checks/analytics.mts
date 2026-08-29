import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatValue } from "../lib/analytics/format.js";

/**
 * The two things that can hurt someone here:
 * a configured metric turning into a query, and a money figure losing digits.
 */

/* ── the whitelist stays a whitelist ─────────────────────────────────────── */

// sources.ts cannot be imported outside Next (it is "server-only"), so this
// reads it. A regression here is a string appearing in the file, which is
// exactly what this can see.
const src = readFileSync(new URL("../lib/analytics/sources.ts", import.meta.url), "utf8");

for (const forbidden of ["$queryRaw", "$executeRaw", "$queryRawUnsafe", "$executeRawUnsafe"]) {
  assert.ok(!src.includes(forbidden), `${forbidden} in sources.ts — a source must not be able to carry SQL`);
}
assert.ok(
  src.includes("const BY_KEY = new Map(SOURCES.map((s) => [s.key, s]))"),
  "getSource is no longer a fixed Map lookup — a sourceKey may now be interpreted rather than resolved",
);
// Pinning the Map's construction is not enough: a `?? SOURCES[0]` on the lookup
// resolves ANY unknown key to a real source, turning the whitelist into a
// suggestion, and left the line above untouched.
assert.ok(
  /getSource = \(key: string\): SourceDef \| undefined => BY_KEY\.get\(key\);/.test(src),
  "getSource no longer returns the bare Map lookup — an unknown sourceKey may now fall back to a real source",
);

const keys = [...src.matchAll(/^\s{4}key: "([^"]+)",$/gm)].map((m) => m[1]);
assert.ok(keys.length >= 10, `only ${keys.length} sources parsed — the check's parse has drifted from the file`);
assert.equal(new Set(keys).size, keys.length, "two sources share a key; one silently shadows the other");

// Every metric the seed configures must resolve to one of them, or a chart
// renders an error the first time anyone opens the page.
const seed = readFileSync(new URL("../prisma/seed.ts", import.meta.url), "utf8");
// The 4th column of each metricSpecs row is the sourceKey.
const seeded = [...seed.matchAll(/^\s*\[.+?,\s*"(?:INTERNAL|MARKET_FEED|RESEARCH_FEED|BROKER)",?\s*"([a-z_.]+)"/gm)].map((m) => m[1]);
assert.ok(seeded.length >= 8, `only ${seeded.length} seeded metrics parsed — the check's parse has drifted from the seed`);
for (const k of new Set(seeded)) {
  assert.ok(keys.includes(k), `seed configures a metric on "${k}", which is not on the whitelist`);
}

/* ── money keeps its digits ──────────────────────────────────────────────── */

assert.equal(formatValue(123_456_78n, "MONEY_MINOR", "USD", 2), "123,456.78 USD");
assert.equal(formatValue(0n, "MONEY_MINOR", "USD", 2), "0.00 USD");
assert.equal(formatValue(5n, "MONEY_MINOR", "USD", 2), "0.05 USD", "a value smaller than one unit lost its leading zero");
assert.equal(formatValue(-45_00n, "MONEY_MINOR", "USD", 2), "−45.00 USD");
assert.equal(formatValue(1234n, "MONEY_MINOR", null, 0), "1,234", "scale 0 emitted a decimal point");

// Past 2^53 a float would round. This is the reason the whole path is bigint.
assert.equal(
  formatValue(9_007_199_254_740_993_99n, "MONEY_MINOR", "USD", 2),
  "9,007,199,254,740,993.99 USD",
  "a large balance was routed through a float and lost its last digits",
);

assert.equal(formatValue(9_876n, "PERCENT_BPS", null, 4), "98.76%");
assert.equal(formatValue(1_08_642n, "RATIO", null, 5), "1.08642");
assert.equal(formatValue(1_500n, "DURATION_MS", null, 0), "1.5s");
assert.equal(formatValue(42n, "COUNT", null, 0), "42");

console.log("ok - analytics sources stay a fixed whitelist, and money figures keep every digit");
