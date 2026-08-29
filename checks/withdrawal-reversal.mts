import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkTransfer } from "../lib/funding/transfer.js";

/**
 * A rejected withdrawal must give the money back.
 *
 * submitWithdrawal debits the ledger when the request is RAISED, not when it is
 * approved — the funds leave the derived balance immediately. So every terminal
 * path that is not a completed payout has to post a compensating leg, or the
 * client's money is destroyed by an ordinary back-office click.
 *
 * This models the ledger arithmetic, then checks the real reject path actually
 * writes the reversal. The model alone would have passed while the bug was live.
 */

type Leg = { amountMinor: bigint; kind: string };

const submit = (amount: bigint, fee: bigint): Leg[] => [
  { amountMinor: -amount, kind: "WITHDRAWAL" },
  ...(fee > 0n ? [{ amountMinor: -fee, kind: "FEE" }] : []),
];

const reject = (amount: bigint, fee: bigint): Leg[] => [
  { amountMinor: amount, kind: "WITHDRAWAL" },
  ...(fee > 0n ? [{ amountMinor: fee, kind: "FEE" }] : []),
];

const net = (legs: Leg[]) => legs.reduce((n, l) => n + l.amountMinor, 0n);

const AMOUNT = 25_000_00n, FEE = 50n;

// A rejected payout must leave the balance exactly where it started.
const rejected = [...submit(AMOUNT, FEE), ...reject(AMOUNT, FEE)];
assert.equal(net(rejected), 0n, "a rejected withdrawal did not return the client's money");

// ...including the fee. Charging a fee for a payout that never happened is theft.
assert.equal(
  net(rejected.filter((l) => l.kind === "FEE")), 0n,
  "the fee on a rejected withdrawal was kept",
);

// The withdrawals aggregate must net to zero too, or lifetime totals and the
// withdrawals-per-day metric keep counting a payout that never left.
assert.equal(
  net(rejected.filter((l) => l.kind === "WITHDRAWAL")), 0n,
  "a rejected withdrawal still counts toward withdrawal totals",
);

// A no-fee withdrawal must not invent a fee reversal.
assert.equal(reject(AMOUNT, 0n).length, 1, "a fee leg was reversed that was never charged");
assert.equal(net([...submit(AMOUNT, 0n), ...reject(AMOUNT, 0n)]), 0n);

// An APPROVED withdrawal keeps the debit — the money really did leave.
assert.equal(net(submit(AMOUNT, FEE)), -(AMOUNT + FEE), "an approved payout did not debit the account");

/* ── the real code, not just the model ───────────────────────────────────── */

const admin = readFileSync(new URL("../lib/admin/actions.ts", import.meta.url), "utf8");
const reject_block = admin.slice(admin.indexOf('if (outcome === "REJECT")'), admin.indexOf("// Four-eyes"));
assert.ok(reject_block.length > 0, "could not locate the reject path — this check has drifted from the code");

assert.ok(
  /tx\.ledgerEntry\.create/.test(reject_block),
  "the reject path writes no ledger entry: a rejected withdrawal destroys the client's money",
);
assert.ok(
  /amountMinor:\s*w\.amountMinor/.test(reject_block),
  "the reject path does not return the withdrawal amount",
);
assert.ok(
  /w\.feeMinor\s*>\s*0n/.test(reject_block),
  "the reject path does not return the fee",
);
// Append-only: a reversal is a new row, never an edit or a delete of the debit.
assert.ok(
  !/ledgerEntry\.(delete|deleteMany|update|updateMany)/.test(reject_block),
  "the reject path mutates or deletes a ledger row — the ledger is append-only",
);

const funding = readFileSync(new URL("../lib/funding/actions.ts", import.meta.url), "utf8");
assert.ok(
  /amountMinor:\s*-quote\.amountMinor/.test(funding),
  "submitWithdrawal no longer debits at submit — if the debit moved to approval, this check's premise is stale",
);

/* ── simulated money must not escape the sandbox ─────────────────────────── */

// A demo balance is invented. If it can reach a live account it becomes
// withdrawable, and then a payout request — through the ordinary UI.
// Exercised against the real rule rather than matched as source text: the guard
// moved into lib/funding/transfer.ts when that module was extracted, and a regex
// pinned to its old location reported the boundary missing when it was intact.
const live = {
  fromAccountId: "a", toAccountId: "b", fromKind: "LIVE", toKind: "LIVE",
  fromCurrency: "USD", toCurrency: "USD", amountMinor: 100n, freeMarginMinor: 10_000n,
};
assert.equal(checkTransfer(live).ok, true, "a live-to-live transfer was refused");
assert.deepEqual(
  checkTransfer({ ...live, fromKind: "DEMO" }), { ok: false, reason: "DEMO" },
  "submitTransfer does not refuse demo accounts: simulated capital can fund a live account",
);
assert.deepEqual(
  checkTransfer({ ...live, toKind: "DEMO" }), { ok: false, reason: "DEMO" },
  "real money can be moved into a demo account, where it is destroyed",
);

const transfer = readFileSync(new URL("../lib/funding/transfer-actions.ts", import.meta.url), "utf8");
assert.ok(
  /checkTransfer\(\{/.test(transfer),
  "submitTransfer no longer routes through checkTransfer, so the demo boundary is not applied",
);
assert.ok(
  /kind: true/.test(transfer),
  "submitTransfer no longer selects account kind, so its demo guard cannot be evaluating a real value",
);

const withdraw = readFileSync(new URL("../lib/funding/actions.ts", import.meta.url), "utf8");
assert.ok(
  /account\.kind === "DEMO"/.test(withdraw),
  "submitWithdrawal does not refuse demo accounts: a simulated balance can raise a real payout",
);

// The guard has to be server-side. A page filtering its own picker is not a control.
const page = readFileSync(new URL("../app/app/funding/transfer/page.tsx", import.meta.url), "utf8");
assert.ok(/kind !== "DEMO"/.test(page), "the transfer page offers demo accounts the server will refuse");

console.log("ok - a rejected withdrawal returns the amount and the fee, as new append-only legs");
console.log("ok - demo balances cannot transfer to a live account or be withdrawn");
