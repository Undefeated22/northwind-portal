/**
 * Preference values, in a plain module.
 *
 * These cannot live in actions.ts: a "use server" file may only export async
 * functions, so a const object exported from it arrives `undefined` in the
 * client component that imports it — which typechecks perfectly and fails at
 * runtime. Same rule as lib/notifications/channels.ts.
 *
 * Every option here is one the product can actually honour.
 */
export const LOCALES = ["en"] as const;

export const TIMEZONES = [
  "UTC", "Europe/London", "Europe/Berlin", "Asia/Dubai", "Asia/Kolkata",
  "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney",
  "America/New_York", "America/Chicago", "America/Los_Angeles",
] as const;

export const PREFERENCE_OPTIONS = { locales: LOCALES, timezones: TIMEZONES };
