import assert from "node:assert/strict";
import { createMockNotificationProvider } from "../lib/providers/notification.js";

/**
 * Keyset paging over the notification inbox.
 *
 * The previous version compared a paged walk against `list({ limit: 1000 })` —
 * the SAME function under test. Mutation testing made every page silently drop
 * its last row, and the check announced "ok - paged every one of 6" while seven
 * existed: the oracle shrank in lockstep with the walk. Any loss uniform across
 * page sizes was invisible by construction.
 *
 * It also never built a timestamp tie, so the whole reason the cursor is
 * composite went unexercised — the id tiebreak could be deleted and the check
 * still passed.
 *
 * Both are fixed: the oracle is a literal count this file controls, and one walk
 * runs with every row sharing an instant.
 */

/* ── 1. a known count, not another call to the code under test ───────────── */

const np = createMockNotificationProvider({ seed: false });
const USER = "user-1";
const SENT = 7;

for (let i = 0; i < SENT; i++) {
  await np.send(USER, { channel: "trading", title: `n${i}`, body: `${i}` } as never);
}

async function walk(provider: typeof np, user: string, limit: number): Promise<Set<string>> {
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let guard = 0; guard < 100; guard++) {
    const page = (await provider.list(user, { limit, cursor } as never)) as never as {
      items: { id: string }[]; nextCursor?: string;
    };
    for (const n of page.items) {
      assert.ok(!seen.has(n.id), `notification ${n.id} delivered twice at limit ${limit}`);
      seen.add(n.id);
    }
    if (!page.nextCursor) return seen;
    cursor = page.nextCursor;
  }
  throw new Error(`paging did not terminate at limit ${limit}`);
}

for (const limit of [1, 2, 3, SENT]) {
  const seen = await walk(np, USER, limit);
  assert.equal(
    seen.size, SENT,
    `paging at limit ${limit} walked ${seen.size} of ${SENT} sent — rows are being lost or dropped per page`,
  );
}

/* ── 2. a timestamp tie is the case the composite cursor exists for ──────── */

// Every row shares an instant, so ordering by createdAt alone is ambiguous and
// the id tiebreak is the only thing preventing a silently skipped row.
const tied = createMockNotificationProvider({
  seed: false,
  clock: () => new Date("2026-08-27T09:00:00.000Z").toISOString(),
} as never);

for (let i = 0; i < SENT; i++) {
  await tied.send(USER, { channel: "trading", title: `t${i}`, body: `${i}` } as never);
}
const tiedSeen = await walk(tied, USER, 2);
assert.equal(
  tiedSeen.size, SENT,
  `paging lost rows when every notification shared a timestamp: walked ${tiedSeen.size} of ${SENT}. ` +
  "The cursor's id tiebreak is missing or does not match the sort order.",
);

/* ── 3. an empty inbox pages cleanly ─────────────────────────────────────── */

const empty = createMockNotificationProvider({ seed: false });
assert.equal((await walk(empty, "nobody", 2)).size, 0, "an empty inbox did not page to zero rows");

console.log(`ok - paging walks all ${SENT} rows at every page size, including when timestamps tie`);
