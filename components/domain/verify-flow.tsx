"use client";

import * as React from "react";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, Check, CloudUpload, ShieldCheck, Clock, FileText } from "lucide-react";
import { STEPS, STEP_SCHEMAS, completedSteps, firstIncompleteStep, type StepKey, type StepStatus } from "@/lib/kyc/schema";
import { saveKycStep, submitKycCase } from "@/app/app/verify/actions";
import { PageHeader } from "@/components/ui/page";
import { Field, Input, Select, Checkbox } from "@/components/ui/field";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";

const COUNTRIES = [
  ["AU", "Australia"], ["CA", "Canada"], ["DE", "Germany"], ["ES", "Spain"], ["FR", "France"],
  ["GB", "United Kingdom"], ["IE", "Ireland"], ["IN", "India"], ["IT", "Italy"], ["JP", "Japan"],
  ["NL", "Netherlands"], ["NZ", "New Zealand"], ["SG", "Singapore"], ["ZA", "South Africa"],
];

const INSTRUMENTS = ["Forex", "Indices", "Commodities", "Shares", "Crypto"];

export function VerifyFlow({
  kycStatus, saved, statuses,
}: {
  kycStatus: "incomplete" | "in-review" | "approved" | "action-required";
  /** Payloads already persisted to KycStep.payload, keyed by step. */
  saved: Partial<Record<StepKey, unknown>>;
  /** Authoritative per-step status from the database. */
  statuses: Partial<Record<StepKey, StepStatus>>;
}) {
  // The resume point comes from the server, so it is right on first paint and
  // survives a device change — it is not recovered from a client effect.
  const [current, setCurrent] = React.useState<StepKey>(() => firstIncompleteStep(statuses));
  const [submitted, setSubmitted] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  const draft = saved;
  const savedAt = Object.keys(saved).length > 0;
  const done = completedSteps(statuses);
  const index = STEPS.findIndex((s) => s.key === current);
  const allDone = done.size === STEPS.length;

  if (kycStatus === "approved") {
    return (
      <Outcome
        tone="pos"
        icon={ShieldCheck}
        title="Your account is fully verified"
        body="All platform features are unlocked. You can fund your account, open live accounts and withdraw."
        action={<LinkButton href="/app/funding/deposit" variant="primary" size="lg">Make a deposit</LinkButton>}
      />
    );
  }

  if (submitted || kycStatus === "in-review") {
    return (
      <Outcome
        tone="accent"
        icon={Clock}
        title="Your documents are being reviewed"
        body="Most reviews finish within one business day. We will notify you as soon as there is a decision, and funding unlocks automatically."
        action={<LinkButton href="/app" variant="secondary" size="lg">Back to dashboard</LinkButton>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Verify your identity"
        description="Regulations require us to confirm who you are before you can fund an account or trade live. About five minutes."
        actions={<Badge tone="demo">Simulated review</Badge>}
      />

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)] items-start">
        {/* Steps are addressable: a completed step can be revisited and corrected. */}
        <nav aria-label="Verification steps" className="bg-surface border border-line rounded-[10px] shadow-e1 p-2">
          <ol className="flex flex-col gap-0.5">
            {STEPS.map((step, i) => {
              const isDone = done.has(step.key);
              const active = step.key === current;
              const reachable = isDone || i <= index || done.size >= i;
              return (
                <li key={step.key}>
                  <button
                    type="button"
                    disabled={!reachable}
                    onClick={() => setCurrent(step.key)}
                    aria-current={active ? "step" : undefined}
                    className={cn(
                      "w-full flex items-center gap-2.5 h-9 px-2.5 rounded-[6px] text-left text-[13px] transition-colors",
                      active ? "bg-accent-soft text-accent font-medium" : "text-ink-2 hover:bg-sunken",
                      !reachable && "opacity-45 cursor-not-allowed hover:bg-transparent",
                    )}
                  >
                    <span
                      className={cn(
                        "grid place-items-center size-5 rounded-full text-[10px] font-semibold shrink-0",
                        isDone ? "bg-pos text-white" : active ? "bg-accent text-accent-fg" : "bg-sunken text-ink-4 border border-line",
                      )}
                    >
                      {isDone ? <Check className="size-3" strokeWidth={3} aria-hidden /> : i + 1}
                    </span>
                    <span className="truncate">{step.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-2 pt-2 border-t border-line px-2.5 pb-1">
            <p className="text-[11.5px] text-ink-3">
              {done.size} of {STEPS.length} complete
              {savedAt && <span className="block text-ink-4">Saved to your account</span>}
            </p>
          </div>
        </nav>

        <div className="bg-surface border border-line rounded-[10px] shadow-e1">
          {serverError && (
            <div className="m-4 mb-0 flex items-start gap-2.5 rounded-[8px] bg-neg-soft px-3 py-2.5" role="alert">
              <p className="text-[13px] text-ink-2">{serverError}</p>
            </div>
          )}
          <StepForm
            key={current}
            step={current}
            defaults={draft[current]}
            pending={pending}
            onBack={index > 0 ? () => setCurrent(STEPS[index - 1].key) : undefined}
            onSaved={(values) =>
              startTransition(async () => {
                setServerError(null);
                const res = await saveKycStep(current, values);
                if (!res.ok) { setServerError(res.error); return; }
                const next = STEPS[index + 1];
                if (next) setCurrent(next.key);
              })
            }
            isLast={index === STEPS.length - 1}
            allDone={allDone}
            onSubmitCase={() =>
              startTransition(async () => {
                setServerError(null);
                const res = await submitKycCase();
                if (!res.ok) { setServerError(res.error); return; }
                setSubmitted(true);
              })
            }
          />
        </div>
      </div>
    </div>
  );
}

function StepForm({
  step, defaults, onBack, onSaved, isLast, allDone, onSubmitCase, pending,
}: {
  step: StepKey;
  defaults: unknown;
  onBack?: () => void;
  onSaved: (values: unknown) => void;
  isLast: boolean;
  allDone: boolean;
  onSubmitCase: () => void;
  pending: boolean;
}) {
  const meta = STEPS.find((s) => s.key === step)!;
  const schema = STEP_SCHEMAS[step];

  // One form component serves five different schemas, so the values are only
  // known per step. `StepFields` is that union, narrowed by the resolver.
  type StepFields = Record<string, unknown>;
  const {
    register, handleSubmit, formState: { errors, isSubmitting }, setValue, watch,
  } = useForm<StepFields>({
    resolver: zodResolver(schema) as unknown as Resolver<StepFields>,
    defaultValues: (defaults as StepFields) ?? {},
    mode: "onBlur",
  });

  const err = (name: string): string | undefined => {
    const entry = (errors as Record<string, { message?: string } | undefined>)[name];
    return entry?.message;
  };

  return (
    <form
      onSubmit={handleSubmit((values) => {
        if (isLast && allDone) { onSubmitCase(); return; }
        onSaved(values);
      })}
      className="flex flex-col"
      noValidate
    >
      <div className="px-5 py-4 border-b border-line">
        <h2 className="text-[16px] font-semibold text-ink">{meta.label}</h2>
        <p className="text-[13px] text-ink-3 mt-0.5">{meta.blurb}</p>
      </div>

      <div className="p-5 grid gap-4 sm:grid-cols-2">
        {step === "personal" && (
          <>
            <Field label="Given name" htmlFor="givenName" required error={err("givenName")}>
              <Input {...register("givenName")} autoComplete="given-name" />
            </Field>
            <Field label="Family name" htmlFor="familyName" required error={err("familyName")}>
              <Input {...register("familyName")} autoComplete="family-name" />
            </Field>
            <Field label="Date of birth" htmlFor="dateOfBirth" required error={err("dateOfBirth")} hint="You must be 18 or over.">
              <Input type="date" {...register("dateOfBirth")} />
            </Field>
            <Field label="Nationality" htmlFor="nationality" required error={err("nationality")}>
              <Select {...register("nationality")} defaultValue="">
                <option value="" disabled>Select a country</option>
                {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </Select>
            </Field>
            <Field label="Phone" htmlFor="phone" required error={err("phone")} className="sm:col-span-2">
              <Input type="tel" {...register("phone")} autoComplete="tel" placeholder="+61 400 000 000" />
            </Field>
          </>
        )}

        {step === "address" && (
          <>
            <Field label="Street address" htmlFor="line1" required error={err("line1")} className="sm:col-span-2">
              <Input {...register("line1")} autoComplete="address-line1" />
            </Field>
            <Field label="Apartment, suite" htmlFor="line2" error={err("line2")} className="sm:col-span-2">
              <Input {...register("line2")} autoComplete="address-line2" />
            </Field>
            <Field label="City" htmlFor="city" required error={err("city")}>
              <Input {...register("city")} autoComplete="address-level2" />
            </Field>
            <Field label="State or region" htmlFor="region" error={err("region")}>
              <Input {...register("region")} autoComplete="address-level1" />
            </Field>
            <Field label="Postcode" htmlFor="postalCode" error={err("postalCode")}>
              <Input {...register("postalCode")} autoComplete="postal-code" />
            </Field>
            <Field label="Country" htmlFor="country" required error={err("country")} hint="Determines which products you can access.">
              <Select {...register("country")} defaultValue="">
                <option value="" disabled>Select a country</option>
                {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
              </Select>
            </Field>
          </>
        )}

        {step === "identity" && (
          <>
            <Field label="Document type" htmlFor="documentKind" required error={err("documentKind")}>
              <Select {...register("documentKind")} defaultValue="">
                <option value="" disabled>Select a document</option>
                <option value="passport">Passport</option>
                <option value="id-card">National ID card</option>
                <option value="drivers-licence">Driver&apos;s licence</option>
              </Select>
            </Field>
            <Field label="Document number" htmlFor="documentNumber" required error={err("documentNumber")}>
              <Input {...register("documentNumber")} autoComplete="off" />
            </Field>
            <Field label="Expiry date" htmlFor="documentExpiry" required error={err("documentExpiry")}>
              <Input type="date" {...register("documentExpiry")} />
            </Field>
            <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
              <Upload
                label="Front of document"
                required
                value={watch("frontKey") as string | undefined}
                error={err("frontKey")}
                onPicked={(key) => setValue("frontKey", key, { shouldValidate: true })}
              />
              <Upload
                label="Back of document"
                value={watch("backKey") as string | undefined}
                error={err("backKey")}
                onPicked={(key) => setValue("backKey", key, { shouldValidate: true })}
              />
            </div>
            <input type="hidden" {...register("frontKey")} />
            <input type="hidden" {...register("backKey")} />
          </>
        )}

        {step === "financial" && (
          <>
            <Field label="Employment status" htmlFor="employmentStatus" required error={err("employmentStatus")}>
              <Select {...register("employmentStatus")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="employed">Employed</option>
                <option value="self-employed">Self-employed</option>
                <option value="student">Student</option>
                <option value="retired">Retired</option>
                <option value="unemployed">Not currently working</option>
              </Select>
            </Field>
            <Field label="Annual income" htmlFor="annualIncome" required error={err("annualIncome")}>
              <Select {...register("annualIncome")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="under-25k">Under 25,000 USD</option>
                <option value="25k-100k">25,000 - 100,000 USD</option>
                <option value="100k-250k">100,000 - 250,000 USD</option>
                <option value="over-250k">Over 250,000 USD</option>
              </Select>
            </Field>
            <Field label="Source of funds" htmlFor="sourceOfFunds" required error={err("sourceOfFunds")}>
              <Select {...register("sourceOfFunds")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="salary">Salary</option>
                <option value="savings">Savings</option>
                <option value="investments">Investments</option>
                <option value="business">Business income</option>
                <option value="inheritance">Inheritance</option>
                <option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Estimated net worth" htmlFor="estimatedNetWorth" required error={err("estimatedNetWorth")}>
              <Select {...register("estimatedNetWorth")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="under-50k">Under 50,000 USD</option>
                <option value="50k-250k">50,000 - 250,000 USD</option>
                <option value="250k-1m">250,000 - 1,000,000 USD</option>
                <option value="over-1m">Over 1,000,000 USD</option>
              </Select>
            </Field>
            <Field
              label="Are you a politically exposed person?"
              htmlFor="isPep"
              required
              error={err("isPep")}
              hint="A PEP holds, or has held, a prominent public function - or is a close relative of someone who does."
              className="sm:col-span-2"
            >
              <Select {...register("isPep")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </Select>
            </Field>
          </>
        )}

        {step === "suitability" && (
          <>
            <Field label="Trading experience" htmlFor="experience" required error={err("experience")}>
              <Select {...register("experience")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="none">None</option>
                <option value="under-1y">Less than a year</option>
                <option value="1-3y">One to three years</option>
                <option value="over-3y">More than three years</option>
              </Select>
            </Field>
            <Field label="Primary objective" htmlFor="objective" required error={err("objective")}>
              <Select {...register("objective")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="income">Income</option>
                <option value="growth">Capital growth</option>
                <option value="speculation">Speculation</option>
                <option value="hedging">Hedging</option>
              </Select>
            </Field>
            <Field label="Instruments you have traded" htmlFor="instrumentsTraded" required error={err("instrumentsTraded")} className="sm:col-span-2">
              <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
                {INSTRUMENTS.map((i) => (
                  <Checkbox key={i} id={`instr-${i}`} value={i} label={i} {...register("instrumentsTraded")} />
                ))}
              </div>
            </Field>
            <Field label="Risk tolerance" htmlFor="riskTolerance" required error={err("riskTolerance")} className="sm:col-span-2">
              <Select {...register("riskTolerance")} defaultValue="">
                <option value="" disabled>Select</option>
                <option value="low">Low - I want to preserve capital</option>
                <option value="medium">Medium - I accept some loss for higher return</option>
                <option value="high">High - I accept substantial loss</option>
              </Select>
            </Field>
            <div className="sm:col-span-2 rounded-[8px] bg-warn-soft p-3.5">
              <Checkbox
                id="acknowledgedRisk"
                {...register("acknowledgedRisk")}
                label="I understand that leveraged trading carries significant risk"
                description="Losses can exceed deposits. This prototype does not provide financial advice and nothing here is a recommendation."
              />
              {err("acknowledgedRisk") && (
                <p className="text-[12.5px] text-neg mt-2" role="alert">{err("acknowledgedRisk")}</p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-line bg-sunken/60">
        <div>
          {onBack && (
            <Button type="button" variant="quiet" size="md" onClick={onBack}>
              <ArrowLeft aria-hidden /> Back
            </Button>
          )}
        </div>
        <Button type="submit" variant="primary" size="md" disabled={isSubmitting || pending}>
          {pending ? "Saving…" : isLast && allDone ? "Submit for review" : "Save and continue"}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </form>
  );
}

/**
 * Stands in for a real upload. A file never enters form state — what is stored
 * is an object-store key, matching `Document.storageKey` in the schema.
 */
function Upload({
  label, value, error, required, onPicked,
}: {
  label: string;
  value?: string;
  error?: string;
  required?: boolean;
  onPicked: (key: string) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const id = `upload-${label.replace(/\s+/g, "-").toLowerCase()}`;

  const pick = (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    // Simulated: a real implementation gets a presigned URL and PUTs directly.
    const key = `kyc/${id}/${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
    setTimeout(() => { onPicked(key); setBusy(false); }, 400);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-ink-2">
        {label}
        {required && <span className="text-neg ml-0.5" aria-hidden>*</span>}
      </span>
      <label
        htmlFor={id}
        className={cn(
          "flex flex-col items-center justify-center gap-2 h-28 rounded-[8px] border border-dashed cursor-pointer",
          "transition-colors text-center px-3",
          error ? "border-neg bg-neg-soft/40" : value ? "border-pos bg-pos-soft/40" : "border-line-2 hover:border-accent hover:bg-accent-soft/30",
        )}
      >
        {busy ? (
          <span className="text-[12.5px] text-ink-3">Uploading…</span>
        ) : value ? (
          <>
            <FileText className="size-5 text-pos" aria-hidden />
            <span className="text-[12px] text-ink-2 break-all">{value.split("/").pop()}</span>
            <span className="text-[11px] text-ink-3">Click to replace</span>
          </>
        ) : (
          <>
            <CloudUpload className="size-5 text-ink-4" aria-hidden />
            <span className="text-[12.5px] text-ink-3">JPEG, PNG or PDF, up to 10 MB</span>
          </>
        )}
      </label>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,application/pdf"
        className="sr-only"
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {error && <p className="text-[12.5px] text-neg" role="alert">{error}</p>}
    </div>
  );
}

function Outcome({
  tone, icon: Icon, title, body, action,
}: {
  tone: "pos" | "accent";
  icon: React.ElementType;
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    <div className="bg-surface border border-line rounded-[10px] shadow-e1 px-6 py-14 flex flex-col items-center text-center gap-4">
      <div className={cn("grid place-items-center size-12 rounded-[12px]", tone === "pos" ? "bg-pos-soft text-pos" : "bg-accent-soft text-accent")}>
        <Icon className="size-5" aria-hidden />
      </div>
      <h2 className="text-[17px] font-semibold text-ink">{title}</h2>
      <p className="text-[13.5px] text-ink-2 max-w-[54ch] leading-relaxed">{body}</p>
      {action}
    </div>
  );
}
