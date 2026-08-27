/**
 * What is left of the demo fixtures.
 *
 * The three personas used to live here as objects. They are now real rows in the
 * database (see prisma/seed.ts), so switching between them means signing in as a
 * different user and every gate, scope and query is exercised for real.
 *
 * Exposure-by-asset-class is still a fixture: positions carry an instrument, but
 * nothing aggregates margin by asset class yet. That lands with the reports.
 */

/** Five asset classes — matches the five validated categorical colour slots. */
export const ALLOCATION = [
  { label: "FX majors", value: 38.2, slot: 1 },
  { label: "Metals", value: 24.6, slot: 2 },
  { label: "Indices", value: 18.1, slot: 3 },
  { label: "Crypto", value: 12.4, slot: 4 },
  { label: "Energy", value: 6.7, slot: 5 },
] as const;
