import assert from "node:assert/strict";
import { parseQuery, toSearchParams, isNarrowed, visibleColumns, DEFAULT_SIZE } from "../lib/table/query.js";
import { csvEscape, toCsv, csvCell } from "../lib/table/render.js";
import { toColumnMeta } from "../lib/table/types.js";
import type { ColumnDef } from "../lib/table/types.js";

// ── query parsing round-trips through the URL ────────────────────────────
const q = parseQuery({ q: "eur", sort: "volume", dir: "asc", page: "3", size: "50", status: "FILLED,WORKING", from: "2026-01-01" });
assert.equal(q.search, "eur");
assert.equal(q.sort, "volume");
assert.equal(q.dir, "asc");
assert.equal(q.page, 3);
assert.equal(q.size, 50);
assert.deepEqual(q.filters.status, ["FILLED", "WORKING"]);
assert.equal(q.from, "2026-01-01");
assert.deepEqual(parseQuery(Object.fromEntries(toSearchParams(q))), q, "query did not round-trip through the URL");

// hostile or malformed input must fall back, never crash or paginate to nowhere
assert.equal(parseQuery({ page: "-5" }).page, 1, "negative page accepted");
assert.equal(parseQuery({ page: "abc" }).page, 1);
assert.equal(parseQuery({ size: "99999" }).size, DEFAULT_SIZE, "unbounded page size accepted");
assert.equal(parseQuery({ dir: "sideways" }).dir, "desc");

// ── the empty state depends on this being right ──────────────────────────
assert.equal(isNarrowed(parseQuery({})), false);
assert.equal(isNarrowed(parseQuery({ q: "x" })), true);
assert.equal(isNarrowed(parseQuery({ from: "2026-01-01" })), true);
assert.equal(isNarrowed(parseQuery({ status: "FILLED" })), true);

// ── column visibility ────────────────────────────────────────────────────
type Row = { a: string; b: string; c: string };
const cols: ColumnDef<Row>[] = [
  { key: "a", header: "A", type: { kind: "text" }, get: (r) => r.a, sticky: true },
  { key: "b", header: "B", type: { kind: "text" }, get: (r) => r.b },
  { key: "c", header: "C", type: { kind: "text" }, get: (r) => r.c, defaultVisible: false },
];
assert.deepEqual(visibleColumns(cols, parseQuery({})).map((c) => c.key), ["a", "b"], "defaultVisible ignored");
assert.deepEqual(visibleColumns(cols, parseQuery({ cols: "c" })).map((c) => c.key), ["a", "c"],
  "a sticky column must never be hideable - it identifies the row");

// metadata must not carry functions across the server/client boundary
const meta = toColumnMeta(cols);
assert.ok(meta.every((m) => !("get" in m)), "column metadata still carries an accessor function");

// ── CSV quoting: a stray comma must not shift every later column ─────────
assert.equal(csvEscape("plain"), "plain");
assert.equal(csvEscape("a,b"), '"a,b"');
assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
assert.equal(csvEscape("line\nbreak"), '"line\nbreak"');

const csv = toCsv(cols, [{ a: "x,1", b: 'q"q', c: "z" }]);
const [head, row] = csv.replace(/^﻿/, "").trim().split("\r\n");
assert.equal(head, "A,B,C");
assert.equal(row, '"x,1","q""q",z', `bad row quoting: ${row}`);

// enum cells export the LABEL, matching what the screen shows
assert.equal(
  csvCell({ kind: "enum", options: [{ value: "FILLED", label: "Filled" }] }, "FILLED"),
  "Filled",
  "CSV exported the raw enum instead of the label shown on screen",
);

console.log("ok - query round-trips, hostile input falls back, sticky columns stay, CSV quotes correctly");

/* ── a sortable header must map to something orderable ───────────────────── */
{
  const { readFileSync } = await import("node:fs");
  const defs = readFileSync(new URL("../lib/reports/definitions.tsx", import.meta.url), "utf8");
  const queries = readFileSync(new URL("../lib/reports/queries.ts", import.meta.url), "utf8");

  // Every column declared sortable must appear in the matching server sort map,
  // or orderBy() silently falls through to the fallback and the table sorts by
  // something the user did not click.
  const maps = Object.fromEntries(
    [...queries.matchAll(/const (\w+_SORT) = \{([^}]*)\}/g)].map(([, name, body]) => [
      name,
      [...body.matchAll(/(\w+):/g)].map((m) => m[1]),
    ]),
  );
  assert.ok(Object.keys(maps).length >= 4, "could not parse the sort maps — this check has drifted");

  // The transactions Amount column is derived from ledger legs and must not
  // claim to be sortable.
  const amountBlock = defs.slice(defs.indexOf('key: "amount", header: "Amount"'));
  assert.match(
    amountBlock.slice(0, 220), /sortable: false/,
    "the transactions Amount column claims to be sortable, but no column exists to order a summed value by",
  );
  assert.ok(!maps.TX_SORT.includes("amount"), "TX_SORT gained an amount key that cannot exist");

  // Symbol must order by the symbol, not by the opaque relation id.
  assert.ok(
    /symbol: "instrument\.symbol"/.test(queries),
    "sorting by Symbol maps to a cuid again, which orders rows meaninglessly",
  );
  assert.ok(
    !/symbol: "instrumentId"/.test(queries),
    "an instrumentId sort mapping is back",
  );
  // ...and orderBy must actually understand a dotted path.
  assert.ok(
    /field\.split\("\."\)/.test(queries),
    "orderBy no longer resolves a relation path, so instrument.symbol emits an invalid orderBy",
  );

  /* ── the cross-check the message above actually promises ───────────────── */

  // Checking `amount` and `symbol` by hand left the general claim untested:
  // deleting `volume: "requestedVolumeMinor"` from ORDER_SORT while the Orders
  // Volume header stayed sortable escaped this check entirely. Every sortable
  // column is now matched against its report's map.
  const REPORTS: [string, string][] = [
    ["transactionColumns", "TX_SORT"],
    ["orderColumns", "ORDER_SORT"],
    ["positionColumns", "POS_SORT"],
    ["leverageColumns", "LEV_SORT"],
  ];

  /** Column keys declared sortable in one exported column array. */
  function sortableKeys(columnsName: string): string[] {
    const start = defs.indexOf(`export const ${columnsName}`);
    assert.notEqual(start, -1, `${columnsName} is gone — this check has drifted from the definitions`);
    // The array ends at the first line that closes it at column 0.
    const end = defs.indexOf("\n];", start);
    const body = defs.slice(start, end);
    const keys: string[] = [];
    for (const entry of body.split(/\n  \{/)) {
      const key = entry.match(/key:\s*"([^"]+)"/)?.[1];
      if (!key) continue;
      // `sortable: true` opts in; anything else (absent, or false) does not.
      if (/sortable:\s*true/.test(entry)) keys.push(key);
    }
    return keys;
  }

  let crossChecked = 0;
  for (const [columnsName, mapName] of REPORTS) {
    const mapped = maps[mapName];
    assert.ok(mapped, `${mapName} is gone from queries.ts — this check has drifted`);
    for (const key of sortableKeys(columnsName)) {
      assert.ok(
        mapped.includes(key),
        `${columnsName} declares "${key}" sortable but ${mapName} has no mapping for it — ` +
        "clicking that header silently sorts by the fallback column instead",
      );
      crossChecked += 1;
    }
  }
  assert.ok(crossChecked >= 12, `only ${crossChecked} sortable columns cross-checked — the parse has drifted`);

  console.log(`ok - all ${crossChecked} sortable headers map to a real ordering, and Symbol sorts by symbol`);
}
