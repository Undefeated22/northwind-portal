import assert from "node:assert/strict";
import { mockNotificationProvider as np } from "../lib/providers/notification.js";

const USER = "user-1";
for (const t of ["a", "b", "c", "d"]) {
  await np.send(USER, { channel: "trading", title: t, body: t } as any).catch(() => {});
}

const seen = new Set<string>();
let cursor: string | undefined;
let guard = 0;
for (;;) {
  const page: any = await np.list(USER, { limit: 2, cursor } as any);
  for (const n of page.items) {
    assert.ok(!seen.has(n.id), `notification ${n.id} delivered twice`);
    seen.add(n.id);
  }
  if (!page.nextCursor || ++guard > 50) break;
  cursor = page.nextCursor;
}
const all: any = await np.list(USER, { limit: 1000 } as any);
assert.equal(seen.size, all.items.length,
  `paging lost rows: walked ${seen.size} of ${all.items.length}`);
console.log(`ok - paged every one of ${seen.size} notifications with no loss or repeat`);
