"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { LOCALES, TIMEZONES } from "./options";

export type SettingsState = {
  ok?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
};

/** ISO 3166-1 alpha-2, uppercased. Not a country list — just a shape. */
const country = z.string().trim().length(2, "Use a two-letter country code.").toUpperCase();

const profileSchema = z.object({
  givenName: z.string().trim().min(1, "Required.").max(60),
  familyName: z.string().trim().min(1, "Required.").max(60),
  displayName: z.string().trim().max(80).optional().or(z.literal("")),
  // E.164. Stored as typed but shape-checked, because a phone that cannot be
  // dialled is worse than an empty one.
  phone: z.string().trim().regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +61412345678.")
    .optional().or(z.literal("")),
  dateOfBirth: z.string().trim().optional().or(z.literal("")),
  nationality: country.optional().or(z.literal("")),
});

const flatten = (e: z.ZodError): Record<string, string> =>
  Object.fromEntries(e.issues.map((i) => [String(i.path[0] ?? "_"), i.message]));

/**
 * Identity details.
 *
 * Name and date of birth are what a verified account was approved against, so
 * once KYC has passed they are read-only here — changing them would silently
 * invalidate the check without re-running it. That is a compliance rule, not a
 * UI preference, so it is enforced on the server.
 */
export async function updateProfile(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const parsed = profileSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: flatten(parsed.error) };
  const d = parsed.data;

  let dob: Date | null = null;
  if (d.dateOfBirth) {
    const t = Date.parse(`${d.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(t)) return { fieldErrors: { dateOfBirth: "Use YYYY-MM-DD." } };
    const age = (Date.now() - t) / 31_557_600_000;
    if (age < 18) return { fieldErrors: { dateOfBirth: "You must be at least 18." } };
    if (age > 120) return { fieldErrors: { dateOfBirth: "Check this date." } };
    dob = new Date(t);
  }

  const locked = user.kycStatus === "approved";
  const existing = await db.profile.findUnique({
    where: { userId: user.id },
    select: { givenName: true, familyName: true, dateOfBirth: true, phone: true },
  });

  if (locked && existing) {
    const changed =
      existing.givenName !== d.givenName ||
      existing.familyName !== d.familyName ||
      (dob?.toISOString().slice(0, 10) ?? null) !== (existing.dateOfBirth?.toISOString().slice(0, 10) ?? null);
    if (changed) {
      return { error: "Your name and date of birth are fixed once verification is approved. Contact support to correct them." };
    }
  }

  await db.profile.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id, givenName: d.givenName, familyName: d.familyName,
      displayName: d.displayName || null, phone: d.phone || null,
      dateOfBirth: dob, nationality: d.nationality || null,
    },
    update: {
      givenName: d.givenName, familyName: d.familyName,
      displayName: d.displayName || null, phone: d.phone || null,
      dateOfBirth: dob, nationality: d.nationality || null,
    },
  });

  // A phone change is an account-takeover signal, so it goes on the security
  // log — but only when the number actually changed. Writing it on every save
  // of a non-empty field filled the log with events that never happened, and
  // said nothing at all when a number was removed.
  const phoneBefore = existing?.phone ?? null;
  const phoneAfter = d.phone || null;
  if (phoneBefore !== phoneAfter) {
    await db.securityEvent.create({
      data: { userId: user.id, kind: "PHONE_CHANGED", ip: null },
    });
  }

  revalidatePath("/app/settings");
  revalidatePath("/app", "layout");
  return { ok: "Profile saved." };
}

const addressSchema = z.object({
  line1: z.string().trim().min(1, "Required.").max(120),
  line2: z.string().trim().max(120).optional().or(z.literal("")),
  city: z.string().trim().min(1, "Required.").max(80),
  region: z.string().trim().max(80).optional().or(z.literal("")),
  postalCode: z.string().trim().max(20).optional().or(z.literal("")),
  country,
});

export async function updateAddress(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const parsed = addressSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: flatten(parsed.error) };
  const d = parsed.data;

  const current = await db.address.findFirst({
    where: { userId: user.id, kind: "RESIDENTIAL" },
    select: { id: true },
  });

  if (current) {
    await db.address.update({
      where: { id: current.id },
      data: { line1: d.line1, line2: d.line2 || null, city: d.city, region: d.region || null, postalCode: d.postalCode || null, country: d.country },
    });
  } else {
    await db.address.create({
      data: {
        userId: user.id, kind: "RESIDENTIAL", isPrimary: true,
        line1: d.line1, line2: d.line2 || null, city: d.city,
        region: d.region || null, postalCode: d.postalCode || null, country: d.country,
      },
    });
  }

  revalidatePath("/app/settings");
  return { ok: "Address saved." };
}

const prefsSchema = z.object({
  locale: z.enum(LOCALES),
  timezone: z.enum(TIMEZONES),
});

export async function updatePreferences(_prev: SettingsState, form: FormData): Promise<SettingsState> {
  const user = await requireUser();
  const parsed = prefsSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: flatten(parsed.error) };

  await db.user.update({
    where: { id: user.id },
    data: { locale: parsed.data.locale, timezone: parsed.data.timezone },
  });

  revalidatePath("/app/settings");
  return { ok: "Preferences saved." };
}
