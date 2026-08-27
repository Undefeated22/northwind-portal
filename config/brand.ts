/**
 * Placeholder identity. Deliberately obvious so it cannot ship by accident —
 * "Northwind" is the canonical sample-data name and reads as a placeholder to
 * any developer. Swap these values, not the components.
 */
export const BRAND = {
  name: "Northwind Markets",
  short: "Northwind",
  /** the mark is drawn, not an asset — see components/shell/brand-mark.tsx */
  tagline: "Client portal",
  supportEmail: "support@example.invalid",
} as const;

/** Nothing in this build touches real money or real market infrastructure. */
export const DEMO_MODE = true;
