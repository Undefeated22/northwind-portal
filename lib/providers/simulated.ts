/**
 * ONE marker for simulated data, for the whole provider layer.
 *
 * Three providers previously declared a private `type Sim = { isSimulated: true }`
 * while four others used the key `simulated`. A badge helper written against one
 * key silently renders nothing for the other four, and the payload most likely
 * to slip through unbadged is a fabricated security alert that reads as real.
 *
 * `isSimulated` is the key, because that is what the Prisma schema settled on
 * (MarketAnalysis.isSimulated).
 */
export type Simulated = { readonly isSimulated: true };

/** Stamp a payload as simulated. */
export const asSimulated = <T extends object>(value: T): T & Simulated => ({ ...value, isSimulated: true });

/** Narrow anything that carries the marker. */
export const isSimulatedPayload = (value: unknown): value is Simulated =>
  typeof value === "object" && value !== null && (value as Simulated).isSimulated === true;
