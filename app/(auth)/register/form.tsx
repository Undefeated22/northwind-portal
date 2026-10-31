"use client";

import { useActionState } from "react";
import { AlertCircle, UserPlus } from "lucide-react";
import { register, type AuthState } from "../actions";
import { Field, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

export function RegisterForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(register, {});

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && (
        <div className="flex items-start gap-2.5 rounded-control bg-neg-soft px-3 py-2.5" role="alert">
          <AlertCircle className="size-4 text-neg shrink-0 mt-0.5" aria-hidden />
          <p className="text-[13px] text-ink-2">{state.error}</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Given name" htmlFor="givenName" required error={state.fieldErrors?.givenName}>
          <Input name="givenName" autoComplete="given-name" autoFocus />
        </Field>
        <Field label="Family name" htmlFor="familyName" required error={state.fieldErrors?.familyName}>
          <Input name="familyName" autoComplete="family-name" />
        </Field>
      </div>

      <Field label="Email" htmlFor="email" required error={state.fieldErrors?.email}>
        <Input name="email" type="email" autoComplete="email" />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        required
        error={state.fieldErrors?.password}
        hint="At least 10 characters. Length beats complexity."
      >
        <Input name="password" type="password" autoComplete="new-password" />
      </Field>

      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1">
        {pending ? "Creating…" : <><UserPlus aria-hidden /> Create account</>}
      </Button>
    </form>
  );
}
