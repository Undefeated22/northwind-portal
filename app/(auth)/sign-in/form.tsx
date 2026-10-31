"use client";

import { useActionState } from "react";
import { AlertCircle, LogIn } from "lucide-react";
import { signIn, type AuthState } from "../actions";
import { Field, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";

export function SignInForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && (
        <div className="flex items-start gap-2.5 rounded-control bg-neg-soft px-3 py-2.5" role="alert">
          <AlertCircle className="size-4 text-neg shrink-0 mt-0.5" aria-hidden />
          <p className="text-[13px] text-ink-2">{state.error}</p>
        </div>
      )}

      <Field label="Email" htmlFor="email" required error={state.fieldErrors?.email}>
        <Input name="email" type="email" autoComplete="email" autoFocus placeholder="you@example.com" />
      </Field>

      <Field label="Password" htmlFor="password" required error={state.fieldErrors?.password}>
        <Input name="password" type="password" autoComplete="current-password" />
      </Field>

      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1">
        {pending ? "Signing in…" : <><LogIn aria-hidden /> Sign in</>}
      </Button>
    </form>
  );
}
