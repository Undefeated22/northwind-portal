import { z } from "zod";

/**
 * The verification questionnaire, as data.
 *
 * Each step is validated independently so a partially-complete case can be
 * saved and resumed — which is the whole point of KycStep carrying its own
 * status in the schema rather than a boolean on the user.
 */

const iso2 = z.string().length(2, "Pick a country");

export const personalSchema = z.object({
  givenName: z.string().min(1, "Enter your given name").max(80),
  familyName: z.string().min(1, "Enter your family name").max(80),
  dateOfBirth: z
    .string()
    .min(1, "Enter your date of birth")
    .refine((v) => {
      const d = Date.parse(v);
      if (Number.isNaN(d)) return false;
      const age = (Date.UTC(2026, 7, 27) - d) / (365.25 * 24 * 3600 * 1000);
      return age >= 18 && age < 120;
    }, "You must be at least 18 to open an account"),
  nationality: iso2,
  phone: z.string().min(6, "Enter a contactable phone number").max(20),
});

export const addressSchema = z.object({
  line1: z.string().min(1, "Enter your street address").max(120),
  line2: z.string().max(120).optional().or(z.literal("")),
  city: z.string().min(1, "Enter your city").max(80),
  region: z.string().max(80).optional().or(z.literal("")),
  postalCode: z.string().max(20).optional().or(z.literal("")),
  country: iso2,
});

export const identitySchema = z.object({
  documentKind: z.enum(["passport", "id-card", "drivers-licence"]),
  documentNumber: z.string().min(4, "Enter the document number").max(40),
  documentExpiry: z
    .string()
    .min(1, "Enter the expiry date")
    .refine((v) => Date.parse(v) > Date.UTC(2026, 7, 27), "That document has already expired"),
  /** Object-store key. The file itself never passes through form state. */
  frontKey: z.string().min(1, "Upload the front of your document"),
  backKey: z.string().optional().or(z.literal("")),
});

export const financialSchema = z.object({
  employmentStatus: z.enum(["employed", "self-employed", "student", "retired", "unemployed"]),
  annualIncome: z.enum(["under-25k", "25k-100k", "100k-250k", "over-250k"]),
  sourceOfFunds: z.enum(["salary", "savings", "investments", "business", "inheritance", "other"]),
  estimatedNetWorth: z.enum(["under-50k", "50k-250k", "250k-1m", "over-1m"]),
  isPep: z.enum(["yes", "no"]),
});

export const suitabilitySchema = z.object({
  experience: z.enum(["none", "under-1y", "1-3y", "over-3y"]),
  instrumentsTraded: z.array(z.string()).min(1, "Select at least one"),
  riskTolerance: z.enum(["low", "medium", "high"]),
  objective: z.enum(["income", "growth", "speculation", "hedging"]),
  acknowledgedRisk: z.literal(true, {
    message: "You must acknowledge the risk disclosure to continue",
  }),
});

export const STEP_SCHEMAS = {
  personal: personalSchema,
  address: addressSchema,
  identity: identitySchema,
  financial: financialSchema,
  suitability: suitabilitySchema,
} as const;

export type StepKey = keyof typeof STEP_SCHEMAS;

export type StepValues = {
  personal: z.infer<typeof personalSchema>;
  address: z.infer<typeof addressSchema>;
  identity: z.infer<typeof identitySchema>;
  financial: z.infer<typeof financialSchema>;
  suitability: z.infer<typeof suitabilitySchema>;
};

export const STEPS: { key: StepKey; label: string; blurb: string }[] = [
  { key: "personal", label: "Personal details", blurb: "Your legal name, date of birth and how to reach you." },
  { key: "address", label: "Residential address", blurb: "Where you live. This determines which products you can access." },
  { key: "identity", label: "Identity document", blurb: "A government-issued photo ID." },
  { key: "financial", label: "Financial profile", blurb: "Income, source of funds and net worth." },
  { key: "suitability", label: "Suitability", blurb: "Your trading experience and objectives." },
];

/**
 * Completion comes from `KycStep.status` in the database, NOT from re-validating
 * the payload on the client.
 *
 * Deriving it from the payload made the client a second source of truth: a step
 * the database had marked COMPLETE but whose payload was absent (or was written
 * under an older schema) read as incomplete, and the flow silently sent the
 * applicant back to a step they had already finished.
 */
export type StepStatus = "PENDING" | "CURRENT" | "COMPLETE" | "ACTION_REQUIRED";

export function completedSteps(statuses: Partial<Record<StepKey, StepStatus>>): Set<StepKey> {
  const done = new Set<StepKey>();
  for (const { key } of STEPS) if (statuses[key] === "COMPLETE") done.add(key);
  return done;
}

/** The first step not yet complete — where "resume" lands you. */
export function firstIncompleteStep(statuses: Partial<Record<StepKey, StepStatus>>): StepKey {
  const done = completedSteps(statuses);
  return STEPS.find((s) => !done.has(s.key))?.key ?? "suitability";
}
