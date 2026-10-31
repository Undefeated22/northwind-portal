"use client";

import { useActionState } from "react";
import { Check, AlertCircle, Lock } from "lucide-react";
import { updateProfile, updateAddress, updatePreferences, type SettingsState } from "@/lib/settings/actions";
import { PREFERENCE_OPTIONS } from "@/lib/settings/options";
import { Field, Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

function Result({ state }: { state: SettingsState }) {
  if (!state.ok && !state.error) return null;
  return (
    <p className={cn(
      "flex items-start gap-1.5 text-[12.5px] rounded-control px-2.5 py-1.5",
      state.ok ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg",
    )}>
      {state.ok ? <Check className="size-3.5 shrink-0 mt-0.5" aria-hidden />
                : <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden />}
      <span>{state.ok ?? state.error}</span>
    </p>
  );
}

export type ProfileValues = {
  givenName: string; familyName: string; displayName: string;
  phone: string; dateOfBirth: string; nationality: string;
};

export function ProfileForm({ values, locked }: { values: ProfileValues; locked: boolean }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateProfile, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {locked && (
        <p className="flex items-start gap-2 text-[12.5px] text-ink-2 bg-sunken rounded-control px-2.5 py-2">
          <Lock className="size-3.5 shrink-0 mt-0.5 text-ink-3" aria-hidden />
          Your legal name and date of birth are fixed now that verification is approved — changing them
          would invalidate a check that has already passed. Support can correct them.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Given name" htmlFor="givenName" required error={state.fieldErrors?.givenName}>
          <Input id="givenName" name="givenName" defaultValue={values.givenName} readOnly={locked} required />
        </Field>
        <Field label="Family name" htmlFor="familyName" required error={state.fieldErrors?.familyName}>
          <Input id="familyName" name="familyName" defaultValue={values.familyName} readOnly={locked} required />
        </Field>
        <Field label="Display name" htmlFor="displayName" hint="What the portal greets you by." error={state.fieldErrors?.displayName}>
          <Input id="displayName" name="displayName" defaultValue={values.displayName} />
        </Field>
        <Field label="Phone" htmlFor="phone" hint="International format, e.g. +61412345678." error={state.fieldErrors?.phone}>
          <Input id="phone" name="phone" type="tel" defaultValue={values.phone} inputMode="tel" />
        </Field>
        <Field label="Date of birth" htmlFor="dateOfBirth" error={state.fieldErrors?.dateOfBirth}>
          <Input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={values.dateOfBirth} readOnly={locked} />
        </Field>
        <Field label="Nationality" htmlFor="nationality" hint="Two-letter country code." error={state.fieldErrors?.nationality}>
          <Input id="nationality" name="nationality" defaultValue={values.nationality} maxLength={2} className="uppercase" />
        </Field>
      </div>
      <Result state={state} />
      <Button type="submit" variant="primary" size="md" className="w-fit" disabled={pending}>
        {pending ? "Saving…" : "Save profile"}
      </Button>
    </form>
  );
}

export type AddressValues = {
  line1: string; line2: string; city: string;
  region: string; postalCode: string; country: string;
};

export function AddressForm({ values }: { values: AddressValues }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updateAddress, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Address line 1" htmlFor="line1" required error={state.fieldErrors?.line1} className="sm:col-span-2">
          <Input id="line1" name="line1" defaultValue={values.line1} required />
        </Field>
        <Field label="Address line 2" htmlFor="line2" error={state.fieldErrors?.line2} className="sm:col-span-2">
          <Input id="line2" name="line2" defaultValue={values.line2} />
        </Field>
        <Field label="City" htmlFor="city" required error={state.fieldErrors?.city}>
          <Input id="city" name="city" defaultValue={values.city} required />
        </Field>
        <Field label="State or region" htmlFor="region" error={state.fieldErrors?.region}>
          <Input id="region" name="region" defaultValue={values.region} />
        </Field>
        <Field label="Postal code" htmlFor="postalCode" error={state.fieldErrors?.postalCode}>
          <Input id="postalCode" name="postalCode" defaultValue={values.postalCode} />
        </Field>
        <Field label="Country" htmlFor="country" required hint="Two-letter country code." error={state.fieldErrors?.country}>
          <Input id="country" name="country" defaultValue={values.country} maxLength={2} className="uppercase" required />
        </Field>
      </div>
      <Result state={state} />
      <Button type="submit" variant="primary" size="md" className="w-fit" disabled={pending}>
        {pending ? "Saving…" : "Save address"}
      </Button>
    </form>
  );
}

export function PreferencesForm({ locale, timezone }: { locale: string; timezone: string }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(updatePreferences, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Language" htmlFor="locale" error={state.fieldErrors?.locale}
          hint="Only English is translated. More would be an option the product cannot honour."
        >
          <Select id="locale" name="locale" defaultValue={locale}>
            {PREFERENCE_OPTIONS.locales.map((l) => <option key={l} value={l}>English</option>)}
          </Select>
        </Field>
        <Field label="Timezone" htmlFor="timezone" hint="Timestamps on your security log and support threads are shown in this zone." error={state.fieldErrors?.timezone}>
          <Select id="timezone" name="timezone" defaultValue={timezone}>
            {PREFERENCE_OPTIONS.timezones.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
          </Select>
        </Field>
      </div>
      <Result state={state} />
      <div className="flex items-center gap-2">
        <Button type="submit" variant="primary" size="md" className="w-fit" disabled={pending}>
          {pending ? "Saving…" : "Save preferences"}
        </Button>
        <Badge tone="neutral">Applies to new page loads</Badge>
      </div>
    </form>
  );
}
