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

/* ── the account registry is the vendor's configuration, not a fixture ────── */
{
  const { createMockTradingPlatformProvider, secretRef, PlatformError } =
    await import("../lib/providers/trading-platform.js");
  const { entitlementsFor } = await import("../lib/platform/entitlements.js");

  // A demo account must not reach the live desk. This silently typechecks either way.
  assert.deepEqual([...entitlementsFor("DEMO")], ["web-trader"], "a demo account was entitled to more than the web trader");
  assert.ok(entitlementsFor("LIVE").includes("hubx"), "a live account lost its HUBx entitlement");
  assert.ok(!entitlementsFor("DEMO").includes("hubx"), "a demo account was entitled to HUBx");

  // The portal supplies real account ids; the built-in fixtures must not leak in.
  const provider = createMockTradingPlatformProvider({
    accounts: {
      "real-account-cuid": {
        platform: "MT5",
        credentialRef: secretRef("sref_mt5_5042100"),
        entitlements: entitlementsFor("LIVE"),
      },
      "real-demo-cuid": {
        platform: "MT4",
        credentialRef: secretRef("sref_mt4_5042102"),
        entitlements: entitlementsFor("DEMO"),
      },
    },
  });

  const live = await provider.brokerSession({
    accountId: "real-account-cuid",
    credentialRef: secretRef("sref_mt5_5042100"),
  });
  assert.equal(live.accountId, "real-account-cuid", "the session was scoped to the wrong account");
  assert.ok(live.scope.includes("hubx"), "a live session lost its HUBx scope");

  // A demo account's token must not open a tool it is not entitled to.
  const demo = await provider.brokerSession({
    accountId: "real-demo-cuid",
    credentialRef: secretRef("sref_mt4_5042102"),
  });
  assert.deepEqual([...demo.scope], ["web-trader"], "a demo session was scoped beyond the web trader");
  await assert.rejects(
    () => provider.getEmbedUrl("hubx", demo.token),
    (e: unknown) => e instanceof PlatformError && e.code === "tool_not_in_scope",
    "a demo token opened HUBx",
  );

  // The fixture ids the mock ships with must be unreachable once a registry is supplied,
  // or the panel goes back to describing an account nobody owns.
  await assert.rejects(
    () => provider.brokerSession({ accountId: "acc-1", credentialRef: secretRef("sref_demo_core_5041882") }),
    (e: unknown) => e instanceof PlatformError && e.code === "unknown_account",
    "a built-in fixture account was still reachable after the registry was replaced",
  );

  // A handle registered to one account cannot broker another's session.
  await assert.rejects(
    () => provider.brokerSession({ accountId: "real-account-cuid", credentialRef: secretRef("sref_mt4_5042102") }),
    (e: unknown) => e instanceof PlatformError && e.code === "credential_mismatch",
    "one account's credential handle brokered another account's session",
  );

  console.log("ok - platform registry is caller-supplied; demo scope cannot reach the live desk");
}
