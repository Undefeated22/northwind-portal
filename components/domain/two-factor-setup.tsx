"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Check, AlertCircle, Copy, ShieldOff } from "lucide-react";
import { startTotpEnrolment, confirmTotpEnrolment, removeTotp } from "@/lib/auth/two-factor";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";

/**
 * TOTP enrolment.
 *
 * The secret is shown once, as text as well as a scannable URI — an app that
 * cannot use a camera still needs a way in. Recovery codes are shown once and
 * cannot be retrieved, which the copy says plainly rather than implying they can
 * be looked up later.
 */
export function TwoFactorSetup({ enrolled }: { enrolled: boolean }) {
  const router = useRouter();
  const [step, setStep] = React.useState<"idle" | "scan" | "done" | "remove">("idle");
  const [secret, setSecret] = React.useState<string | null>(null);
  const [uri, setUri] = React.useState<string | null>(null);
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  const begin = () =>
    start(async () => {
      setError(null);
      const r = await startTotpEnrolment();
      if (!r.ok) return setError(r.error);
      setSecret(r.secret);
      setUri(r.uri);
      setStep("scan");
    });

  const confirm = () =>
    start(async () => {
      setError(null);
      const r = await confirmTotpEnrolment({ code });
      if (!r.ok) return setError(r.error);
      setCodes(r.recoveryCodes ?? []);
      setSecret(null);
      setUri(null);
      setCode("");
      setStep("done");
      router.refresh();
    });

  const remove = () =>
    start(async () => {
      setError(null);
      const r = await removeTotp({ code });
      if (!r.ok) return setError(r.error);
      setCode("");
      setStep("idle");
      router.refresh();
    });

  const field =
    "h-11 w-full max-w-[220px] px-3 rounded-control border border-line-2 bg-surface text-[16px] text-ink " +
    "outline-none font-[family-name:var(--font-mono)] tracking-[0.3em] placeholder:tracking-normal focus:border-accent";

  if (codes && step === "done") {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex items-center gap-2 text-[13.5px] text-pos">
          <Check className="size-4" aria-hidden /> Two-factor is on.
        </p>
        <div className="rounded-control border border-warn/40 bg-warn-soft p-4">
          <p className="text-[13px] font-semibold text-ink">Save these recovery codes now</p>
          <p className="text-[12.5px] text-ink-2 mt-0.5 leading-relaxed">
            Each works once, if you lose your phone. They are shown here and nowhere else — we store
            only a hash, so we cannot show them to you again or read them back.
          </p>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1 mt-3 font-[family-name:var(--font-mono)] text-[13px] text-ink">
            {codes.map((c) => <li key={c}>{c}</li>)}
          </ul>
          <Button
            variant="secondary" size="sm" className="mt-3"
            onClick={() => void navigator.clipboard?.writeText(codes.join("\n"))}
          >
            <Copy aria-hidden /> Copy all
          </Button>
        </div>
        <Button variant="quiet" size="sm" className="w-fit" onClick={() => setCodes(null)}>
          I have saved them
        </Button>
      </div>
    );
  }

  if (enrolled) {
    return (
      <div className="flex flex-col gap-2.5">
        {step !== "remove" ? (
          <Button variant="secondary" size="md" className="w-fit" onClick={() => setStep("remove")}>
            <ShieldOff aria-hidden /> Turn off
          </Button>
        ) : (
          <>
            <p className="text-[12.5px] text-ink-2">
              Enter a current code to switch it off. Without one, someone holding your signed-in
              session could remove the protection.
            </p>
            <input
              value={code} onChange={(e) => setCode(e.currentTarget.value)}
              inputMode="numeric" placeholder="000000" maxLength={10}
              aria-label="Current authentication code" className={field}
            />
            <div className="flex gap-2">
              <Button variant="danger" size="md" disabled={pending || code.length < 6} onClick={remove}>
                {pending ? "Checking…" : "Turn off two-factor"}
              </Button>
              <Button variant="quiet" size="md" onClick={() => { setStep("idle"); setError(null); }}>
                Cancel
              </Button>
            </div>
          </>
        )}
        {error && <Msg error={error} />}
      </div>
    );
  }

  if (step === "scan" && secret) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-ink-2 leading-relaxed">
          Add this key to an authenticator app, then enter the code it shows.
        </p>
        <div className="rounded-control border border-line bg-sunken px-3 py-2.5">
          <p className="label mb-1">Setup key</p>
          <code className="block text-[14px] font-[family-name:var(--font-mono)] text-ink break-all tracking-[0.08em]">
            {secret}
          </code>
          <Button
            variant="quiet" size="sm" className="mt-1.5"
            onClick={() => void navigator.clipboard?.writeText(secret)}
          >
            <Copy aria-hidden /> Copy key
          </Button>
        </div>
        {uri && (
          <details className="text-[12.5px]">
            <summary className="cursor-pointer text-ink-3 select-none">Or use the setup link</summary>
            <code className="block mt-1.5 text-[11px] font-[family-name:var(--font-mono)] text-ink-3 break-all">
              {uri}
            </code>
          </details>
        )}
        <input
          value={code} onChange={(e) => setCode(e.currentTarget.value)}
          inputMode="numeric" placeholder="000000" maxLength={10}
          aria-label="Code from your authenticator app" className={field}
        />
        {error && <Msg error={error} />}
        <div className="flex gap-2">
          <Button variant="primary" size="md" disabled={pending || code.length < 6} onClick={confirm}>
            {pending ? "Checking…" : "Confirm and turn on"}
          </Button>
          <Button variant="quiet" size="md" onClick={() => { setStep("idle"); setSecret(null); setError(null); }}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button variant="primary" size="md" className="w-fit" disabled={pending} onClick={begin}>
        <KeyRound aria-hidden /> {pending ? "Preparing…" : "Set up"}
      </Button>
      {error && <Msg error={error} />}
    </div>
  );
}

function Msg({ error }: { error: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-[12.5px] text-neg")}>
      <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden /> {error}
    </p>
  );
}

export function TwoFactorBadge({ count }: { count: number }) {
  return <Badge tone={count > 0 ? "positive" : "warning"}>{count > 0 ? "On" : "Not set up"}</Badge>;
}
