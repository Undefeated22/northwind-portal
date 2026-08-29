"use client";

import * as React from "react";
import { useActionState } from "react";
import { AlertCircle, ArrowRight, ShieldCheck, FlaskConical, TriangleAlert } from "lucide-react";
import { openAccount, type OpenState } from "@/app/app/accounts/new/actions";
import { Field, Input, Select } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

const LEVERAGE = [50, 100, 200, 400, 500];

export function OpenAccountForm({ verified, defaultDemo }: { verified: boolean; defaultDemo: boolean }) {
  const [state, action, pending] = useActionState<OpenState, FormData>(openAccount, {});
  // An unverified client can only open a demo account, so that is preselected
  // rather than letting them fill in a form that will be refused.
  const [kind, setKind] = React.useState<"LIVE" | "DEMO">(defaultDemo || !verified ? "DEMO" : "LIVE");
  const [leverage, setLeverage] = React.useState(200);

  const highLeverage = leverage > 200;

  return (
    <form action={action} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] items-start" noValidate>
      <div className="rounded-[10px] border border-line bg-surface shadow-e1 p-5 flex flex-col gap-5">
        {state.error && (
          <div className="flex items-start gap-2.5 rounded-[8px] bg-neg-soft px-3 py-2.5" role="alert">
            <AlertCircle className="size-4 text-neg shrink-0 mt-0.5" aria-hidden />
            <p className="text-[13px] text-ink-2">{state.error}</p>
          </div>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Account type</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {([
              { v: "LIVE" as const, icon: ShieldCheck, title: "Live account", body: "Real funds, real execution.", locked: !verified },
              { v: "DEMO" as const, icon: FlaskConical, title: "Demo account", body: "10,000 in simulated funds.", locked: false },
            ]).map((o) => (
              <label
                key={o.v}
                className={cn(
                  "flex items-start gap-3 rounded-[8px] border p-3.5 cursor-pointer transition-colors",
                  kind === o.v ? "border-accent bg-accent-soft/40" : "border-line hover:border-line-2",
                  o.locked && "opacity-55 cursor-not-allowed",
                )}
              >
                <input
                  type="radio" name="kind" value={o.v} checked={kind === o.v} disabled={o.locked}
                  onChange={() => setKind(o.v)}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <o.icon className="size-4 text-ink-3" aria-hidden />
                    <span className="text-[13.5px] font-medium text-ink">{o.title}</span>
                    {o.locked && <Badge tone="warning">Needs verification</Badge>}
                  </span>
                  <span className="block text-[12px] text-ink-3 mt-0.5">{o.body}</span>
                </span>
              </label>
            ))}
          </div>
          {!verified && (
            <p className="text-[12.5px] text-ink-3">
              Live accounts unlock once verification is approved.{" "}
              <a href="/app/verify" className="text-accent hover:underline underline-offset-4">Verify now</a>
            </p>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Account name" htmlFor="nickname" required error={state.fieldErrors?.nickname} hint="Only you see this.">
            <Input name="nickname" defaultValue={kind === "DEMO" ? "Practice" : "Main"} maxLength={40} />
          </Field>

          <Field label="Pricing" htmlFor="accountType" required error={state.fieldErrors?.accountType}>
            <Select name="accountType" defaultValue="standard">
              <option value="standard">Standard — spread only, no commission</option>
              <option value="raw">Raw ECN — tighter spread plus commission</option>
            </Select>
          </Field>

          <Field label="Base currency" htmlFor="currency" required error={state.fieldErrors?.currency} hint="Cannot be changed later. Only USD is available while the platform holds no exchange rates.">
            <Select name="currency" defaultValue="USD">
              {["USD"].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>

          <Field label="Leverage" htmlFor="leverage" required error={state.fieldErrors?.leverage}>
            <Select name="leverage" value={leverage} onChange={(e) => setLeverage(Number(e.currentTarget.value))}>
              {LEVERAGE.map((l) => <option key={l} value={l}>1:{l}</option>)}
            </Select>
          </Field>
        </div>

        {/* Leverage is a risk decision, so raising it says what it costs. */}
        {highLeverage && (
          <div className="flex gap-2.5 rounded-[8px] bg-warn-soft px-3 py-2.5">
            <TriangleAlert className="size-4 text-warn shrink-0 mt-0.5" aria-hidden />
            <p className="text-[12.5px] text-ink-2 leading-relaxed">
              At 1:{leverage} a move of {(100 / leverage).toFixed(2)}% against you wipes out the margin backing a
              position. Higher leverage does not increase expected return — it shortens the distance to a stop-out.
            </p>
          </div>
        )}

        <div className="flex items-center gap-3 pt-1">
          <Button type="submit" variant="primary" size="lg" disabled={pending}>
            {pending ? "Opening…" : `Open ${kind === "DEMO" ? "demo" : "live"} account`} <ArrowRight aria-hidden />
          </Button>
          <LinkButton href="/app/accounts" variant="quiet" size="lg">Cancel</LinkButton>
        </div>
      </div>

      <aside className="rounded-[10px] border border-line bg-surface shadow-e1 p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[13.5px] font-semibold text-ink">What happens next</h2>
          <Badge tone="demo">Simulated</Badge>
        </div>
        <ol className="flex flex-col gap-2.5">
          {[
            ["Account created", "Immediately, with its own number."],
            [kind === "DEMO" ? "Simulated funds credited" : "Fund the account", kind === "DEMO" ? "10,000 in practice capital." : "Deposit from the funding page."],
            ["Start trading", "The terminal picks it up straight away."],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="grid place-items-center size-5 rounded-full bg-sunken border border-line text-[10px] font-semibold text-ink-3 shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span>
                <span className="block text-[13px] text-ink">{t}</span>
                <span className="block text-[12px] text-ink-3">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </aside>
    </form>
  );
}
