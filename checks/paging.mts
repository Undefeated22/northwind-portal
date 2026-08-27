import assert from "node:assert/strict";
import { paginate, encodeCursor, decodeCursor } from "../lib/providers/paging.js";

const rows = [
  { at: "2026-08-27T10:00:00.000Z", id: "e" },
  { at: "2026-08-27T09:00:00.000Z", id: "d" },
  { at: "2026-08-27T09:00:00.000Z", id: "c" },
  { at: "2026-08-27T08:00:00.000Z", id: "b" },
  { at: "2026-08-27T08:00:00.000Z", id: "a" },
];
const seen: string[] = [];
let cursor: string | undefined;
for (let i = 0; i < 10; i++) {
  const page = paginate(rows, 2, cursor);
  seen.push(...page.items.map((r) => r.id));
  if (!page.hasMore) break;
  cursor = page.nextCursor;
}
assert.deepEqual(seen, ["e", "d", "c", "b", "a"], `lost rows while paging: ${seen.join(",")}`);
assert.deepEqual(decodeCursor(encodeCursor({ at: "x", id: "y" })), { at: "x", id: "y" });
assert.equal(decodeCursor("not-a-cursor!!"), undefined);
console.log("ok - keyset paging walks every row including ties");
