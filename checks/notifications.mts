import assert from "node:assert/strict";

/**
 * Notification scoping and ordering, without a database.
 * Mirrors lib/notifications/queries.ts and actions.ts.
 */
type N = { id: string; userId: string; channel: string; readAt: number | null; createdAt: number };

const rows: N[] = [
  { id: "a", userId: "u1", channel: "SECURITY", readAt: null, createdAt: 5 },
  { id: "b", userId: "u1", channel: "TRADING", readAt: null, createdAt: 9 },
  { id: "c", userId: "u1", channel: "TRADING", readAt: 7, createdAt: 8 },
  { id: "d", userId: "u2", channel: "SECURITY", readAt: null, createdAt: 10 },
];

/** markRead: the WHERE carries the ownership check, never just the id. */
const markRead = (all: N[], id: string, userId: string) =>
  all.filter((n) => n.id === id && n.userId === userId && n.readAt === null).length;

// A foreign id must match nothing — this is the whole control.
assert.equal(markRead(rows, "d", "u1"), 0, "a foreign notification id was writable");
assert.equal(markRead(rows, "a", "u1"), 1, "the owner could not mark their own");
// Already-read is a no-op, not an error that confirms the row exists.
assert.equal(markRead(rows, "c", "u1"), 0);

/** markAllRead scoped to a channel must not touch other channels. */
const markAllRead = (all: N[], userId: string, channel?: string) =>
  all.filter((n) => n.userId === userId && n.readAt === null && (!channel || n.channel === channel));

const clearedSecurity = markAllRead(rows, "u1", "SECURITY");
assert.deepEqual(clearedSecurity.map((n) => n.id), ["a"]);
assert.ok(
  !clearedSecurity.some((n) => n.channel === "TRADING"),
  "clearing one channel also cleared another",
);
// And it never reaches another user.
assert.ok(!markAllRead(rows, "u1").some((n) => n.userId !== "u1"), "mark-all crossed a user boundary");

/** The tray sorts unread first, then newest — the reason you opened it on top. */
const tray = [...rows.filter((n) => n.userId === "u1")].sort(
  (x, y) => (x.readAt === null ? 0 : 1) - (y.readAt === null ? 0 : 1) || y.createdAt - x.createdAt,
);
assert.deepEqual(tray.map((n) => n.id), ["b", "a", "c"], "tray ordering is wrong");

console.log("ok - notifications: foreign ids unwritable, channel clearing is scoped, unread sorts first");
