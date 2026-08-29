import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Notification scoping and ordering, read from the real source.
 *
 * The previous version declared a local rows array and its own markRead /
 * markAllRead / tray-sort, then asserted against those. Mutation testing dropped
 * `userId` from markRead's WHERE — a textbook IDOR, and the exact property the
 * check's own message named — dropped the channel term from markAllRead so
 * clearing Promotions cleared Security, inverted the tray's unread-first
 * ordering, and dropped `userId` from the unread counts so the bell leaked every
 * user's volume. It caught NONE of them. Its only import was node:assert.
 *
 * All four properties are WHERE-clause and orderBy SHAPE, so they are checkable
 * without a database — which is why reading the source is the right instrument
 * here rather than a model. Same approach as checks/analytics.mts.
 */

const actions = readFileSync(new URL("../lib/notifications/actions.ts", import.meta.url), "utf8");
const queries = readFileSync(new URL("../lib/notifications/queries.ts", import.meta.url), "utf8");

/** Every `db.notification.<op>({ ... })` call, with its argument text. */
function notificationCalls(src: string, file: string): { op: string; body: string }[] {
  const calls: { op: string; body: string }[] = [];
  const re = /(?:db|tx)\.notification\.(\w+)\(/g;
  for (const m of re.exec.length ? [...src.matchAll(re)] : []) {
    // Walk braces from the call site to find the argument object.
    let depth = 0, i = m.index + m[0].length;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") { if (depth === 0) break; depth--; }
    }
    calls.push({ op: m[1], body: src.slice(start, i) });
  }
  assert.ok(calls.length > 0, `no db.notification calls parsed from ${file} — this check has drifted from the code`);
  return calls;
}

/* ── every write is scoped to its owner ──────────────────────────────────── */

const writes = notificationCalls(actions, "actions.ts").filter((c) => /^(update|updateMany|delete|deleteMany)/.test(c.op));
assert.ok(writes.length >= 2, `expected at least two notification writes, parsed ${writes.length}`);

for (const w of writes) {
  assert.ok(
    /\buserId\b/.test(w.body),
    `db.notification.${w.op} has no userId in its filter — a guessed notification id is writable by anyone`,
  );
}

// A bare `update`/`delete` addresses one row BY ID ONLY: Prisma will not accept
// a userId beside it in the where, so ownership cannot be enforced there.
for (const c of notificationCalls(actions, "actions.ts")) {
  assert.ok(
    c.op !== "update" && c.op !== "delete",
    `db.notification.${c.op} addresses a row by id alone — use updateMany so ownership can be part of the filter`,
  );
}

/* ── clearing one channel must not clear another ─────────────────────────── */

const markAll = actions.slice(actions.indexOf("markAllRead"));
assert.ok(
  /channel\s*\?\s*\{\s*channel/.test(markAll),
  "markAllRead no longer narrows by channel — clearing Promotions would clear Security",
);
assert.ok(/\buserId\b/.test(markAll.slice(0, markAll.indexOf("}"))) || /\buserId\b/.test(markAll),
  "markAllRead is not scoped to the caller");

/* ── the tray shows unread first, then newest ────────────────────────────── */

const tray = queries.slice(queries.indexOf("getRecentNotifications"));
assert.ok(
  /nulls:\s*"first"/.test(tray),
  'the tray no longer sorts unread first — readAt nulls must sort "first" or new notifications fall below read ones',
);
const nullsAt = tray.indexOf('nulls: "first"');
const createdAt = tray.indexOf('createdAt: "desc"');
assert.ok(createdAt > nullsAt && nullsAt !== -1,
  "unread-first no longer precedes newest-first, so ordering is decided by date alone");

/* ── every read is scoped too ────────────────────────────────────────────── */

/**
 * A call may pass its filter as an identifier — `where` built a few lines above.
 * Resolve one hop so the check sees the real predicate; without this it reports
 * a false positive on listNotifications, which IS scoped.
 */
function filterText(body: string, src: string): string {
  const named = body.match(/where:\s*([A-Za-z_$][\w$]*)\s*[,}]/) ?? body.match(/\bwhere\b\s*[,}]/);
  if (!named) return body;
  const ident = named[1] ?? "where";
  const decl = src.indexOf(`const ${ident} = {`);
  if (decl === -1) return body;
  let depth = 0, i = src.indexOf("{", decl);
  const start = i;
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (depth === 0) { i++; break; } }
  }
  return body + src.slice(start, i);
}

for (const c of notificationCalls(queries, "queries.ts")) {
  assert.ok(
    /\buserId\b/.test(filterText(c.body, queries)),
    `db.notification.${c.op} in queries.ts has no userId — it counts or lists every user's notifications`,
  );
}

console.log("ok - notifications: every query is userId-scoped, writes go through updateMany, channel clearing stays narrow, tray sorts unread first");
