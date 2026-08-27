import assert from "node:assert/strict";
import { secretRef } from "../lib/providers/secret-ref.js";
import { mockTradingPlatformProvider as tp } from "../lib/providers/trading-platform.js";

const REF = secretRef("sref_demo_core_5041882");
const a = await tp.brokerSession({ accountId: "acc-1", credentialRef: REF });
const b = await tp.brokerSession({ accountId: "acc-1", credentialRef: REF });
assert.notEqual(a.token, b.token, "two sessions minted the same token");
assert.ok(!a.token.includes("acc-1"), "token leaks the account id");
assert.ok(a.token.length > 24, "token too short to be unguessable");

for (let i = 0; i < 200; i++) await tp.getEmbedUrl("web-trader", a.token);
const still = await tp.getEmbedUrl("web-trader", a.token);
assert.ok(still, "session expired from read count rather than elapsed time");
assert.ok(!still.sandbox.includes("allow-same-origin"), "sandbox still grants same-origin");
assert.throws(() => secretRef("hunter2"), /never pass a real credential/i);
console.log("ok - tokens unguessable, sessions survive reads, sandbox contained");
