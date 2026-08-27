/**
 * Smallest thing that fails if address generation breaks again.
 * Run: npm run check   (or node --experimental-strip-types)
 */
import assert from "node:assert/strict";
import { ASSETS, demoAddress } from "../lib/demo/funding.js";

const seen = new Map<string, string>();

for (const asset of ASSETS) {
  for (const network of asset.networks) {
    const address = demoAddress(asset.id, network.id);

    // the bug this guards: chars[negative] === undefined, concatenated as text
    assert.ok(!address.includes("undefined"), `${asset.id}/${network.id} -> ${address}`);
    assert.match(address, /^(TDEMO|0xDEMO|bc1demo)[0-9a-f]+$/, `${asset.id}/${network.id} -> ${address}`);

    // deterministic: same inputs, same address, every call
    assert.equal(demoAddress(asset.id, network.id), address, `${asset.id}/${network.id} not stable`);

    // distinct rails must not collide onto one address
    const key = `${asset.id}/${network.id}`;
    for (const [other, addr] of seen) {
      assert.notEqual(addr, address, `${key} collides with ${other}`);
    }
    seen.set(key, address);
  }
}

console.log(`ok — ${seen.size} asset/network rails generate valid, distinct, stable addresses`);
