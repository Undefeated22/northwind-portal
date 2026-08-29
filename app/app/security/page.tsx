import type { Metadata } from "next";
import { ShieldCheck, Monitor, History, Puzzle, TriangleAlert } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession, requireUser } from "@/lib/auth/dal";
import { listConsents } from "@/lib/integrations/consent";
import { RevokeConsentButton } from "@/components/domain/revoke-consent";
import { RevokeSessionButton, RevokeOthersButton, RemoveDeviceButton } from "@/components/domain/security-controls";
import { PageHeader, Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { formatDateTime, formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Security" };

const EVENT_LABEL: Record<string, string> = {
  LOGIN_SUCCEEDED: "Signed in",
  LOGIN_FAILED: "Failed sign-in",
  PASSWORD_CHANGED: "Password changed",
  TWO_FACTOR_ENROLLED: "Two-factor enrolled",
  TWO_FACTOR_REMOVED: "Two-factor removed",
  SESSION_REVOKED: "Session revoked",
  SUSPICIOUS_LOGIN: "Suspicious sign-in",
  WITHDRAWAL_ADDRESS_ADDED: "Withdrawal address added",
  WITHDRAWAL_ADDRESS_USED: "Withdrawal address first used",
  EMAIL_CHANGED: "Email changed",
  PHONE_CHANGED: "Phone changed",
  ACCOUNT_LOCKED: "Account locked",
  ACCOUNT_UNLOCKED: "Account unlocked",
  MFA_CHALLENGE_FAILED: "Two-factor challenge failed",
  API_KEY_CREATED: "API key created",
  API_KEY_REVOKED: "API key revoked",
};

/** Events that should draw the eye — the account-takeover set. */
const ALARMING = new Set([
  "LOGIN_FAILED", "SUSPICIOUS_LOGIN", "WITHDRAWAL_ADDRESS_ADDED",
  "MFA_CHALLENGE_FAILED", "ACCOUNT_LOCKED", "PASSWORD_CHANGED", "TWO_FACTOR_REMOVED",
]);

export default async function SecurityPage() {
  const [user, session] = await Promise.all([requireUser(), requireSession()]);

  const [sessions, devices, factors, events, consents] = await Promise.all([
    db.session.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, ip: true, userAgent: true, lastSeenAt: true, createdAt: true, expiresAt: true },
    }),
    db.trustedDevice.findMany({
      where: { userId: user.id },
      orderBy: { lastUsedAt: "desc" },
      select: { id: true, label: true, lastUsedAt: true, expiresAt: true },
    }),
    db.twoFactorMethod.findMany({
      where: { userId: user.id },
      select: { id: true, kind: true, confirmedAt: true },
    }),
    db.securityEvent.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, kind: true, ip: true, userAgent: true, createdAt: true },
    }),
    listConsents(),
  ]);

  const active = factors.filter((f) => f.confirmedAt);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Security"
        description="Where you are signed in, what has happened on your account, and which services you have authorised."
      />

      {/* Two-factor is the single biggest lever, so it leads. */}
      <Section title="Two-factor authentication">
        <div className={cn(
          "rounded-[10px] border shadow-e1 p-4 flex items-start gap-3",
          active.length ? "border-line bg-surface" : "border-transparent bg-warn-soft",
        )}>
          <span className={cn(
            "grid place-items-center size-9 rounded-[9px] shrink-0",
            active.length ? "bg-pos-soft text-pos" : "bg-warn/15 text-warn",
          )}>
            {active.length ? <ShieldCheck className="size-4.5" aria-hidden /> : <TriangleAlert className="size-4.5" aria-hidden />}
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[14px] font-semibold text-ink">
              {active.length ? "Two-factor is on" : "Two-factor is not set up"}
            </p>
            <p className="text-[13px] text-ink-2 mt-0.5">
              {active.length
                ? `${active.length} confirmed method${active.length === 1 ? "" : "s"}. Withdrawals require a second factor.`
                : "Withdrawals already require a one-time code, but nothing else on the account is protected by a second factor. In a live deployment this is where you would enrol one."}
            </p>
          </div>
          {/* No enrolment flow exists, so no button pretends to open one. The
              withdrawal step below is the second factor this prototype does
              enforce, and it is honest about being a fixed demo code. */}
          <span className="text-[12px] text-ink-3 text-right shrink-0 max-w-[190px] leading-snug">
            Enrolment is not built in this prototype.
          </span>
        </div>
      </Section>

      <Section
        title="Active sessions"
        description="Signing out elsewhere ends every session except this one."
        actions={<RevokeOthersButton count={sessions.filter((s) => s.id !== session.id).length} />}
      >
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                <Monitor className="size-4 text-ink-3 shrink-0 mt-0.5" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-ink">
                    {s.userAgent ? shortUa(s.userAgent) : "Unknown device"}
                    {s.id === session.id && <Badge tone="accent" className="ml-2">This device</Badge>}
                  </p>
                  <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                    {s.ip ?? "no IP recorded"} · last seen {formatRelative(s.lastSeenAt)} · expires {formatRelative(s.expiresAt)}
                  </p>
                </div>
                {s.id !== session.id && <RevokeSessionButton sessionId={s.id} />}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Trusted devices">
        {devices.length ? (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <ul className="divide-y divide-line">
              {devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <Monitor className="size-4 text-ink-3 shrink-0" aria-hidden />
                  <span className="text-[13px] text-ink flex-1">{d.label ?? "Unnamed device"}</span>
                  <span className="text-[11.5px] text-ink-3">
                    {d.lastUsedAt ? `used ${formatRelative(d.lastUsedAt)}` : "never used"}
                  </span>
                  <RemoveDeviceButton deviceId={d.id} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={Monitor} title="No trusted devices" description="Marking a device as trusted skips the second factor on it for 30 days." />
          </div>
        )}
      </Section>

      {/* Consent is a security concern, so it lives here rather than in settings. */}
      <Section title="Connected services" description="Withdrawing consent stops the service loading immediately.">
        {consents.length ? (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            <ul className="divide-y divide-line">
              {dedupeLatest(consents).map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Puzzle className="size-4 text-ink-3 shrink-0" aria-hidden />
                  <div className="min-w-[180px] flex-1">
                    <p className="text-[13px] text-ink">{c.integration.displayName}</p>
                    <p className="text-[11.5px] text-ink-3">
                      {c.integration.vendor} · v{c.termsVersion} · {formatRelative(c.acceptedAt)}
                    </p>
                  </div>
                  {c.termsVersion !== c.integration.currentTermsVersion && c.action === "GRANTED" && (
                    <Badge tone="warning">Terms updated</Badge>
                  )}
                  <Badge tone={c.action === "GRANTED" ? "positive" : "neutral"}>
                    {c.action === "GRANTED" ? "Authorised" : "Withdrawn"}
                  </Badge>
                  {c.action === "GRANTED" && <RevokeConsentButton integrationKey={c.integration.key} />}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={Puzzle} title="No services authorised" description="Third-party tools you agree to appear here." />
          </div>
        )}
      </Section>

      <Section title="Security activity" description="Append-only. These records are never edited or removed.">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          {events.length ? (
            <ul className="divide-y divide-line">
              {events.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-4 py-2.5">
                  <span className={cn(
                    "mt-1 size-1.5 rounded-full shrink-0",
                    ALARMING.has(e.kind) ? "bg-warn" : "bg-line-2",
                  )} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-ink">{EVENT_LABEL[e.kind] ?? e.kind}</p>
                    <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                      {formatDateTime(e.createdAt, user.timezone)} · {e.ip ?? "no IP"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={History} title="No security events" description="Sign-ins and account changes will be listed here." />
          )}
        </div>
      </Section>
    </div>
  );
}

/** One row per integration — the latest event decides the current state. */
function dedupeLatest<T extends { integration: { key: string } }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.integration.key) ? false : (seen.add(r.integration.key), true)));
}

/** A user agent string is not something to show a person verbatim. */
function shortUa(ua: string): string {
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android"
    : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari"
    : /Firefox\//.test(ua) ? "Firefox" : "Unknown browser";
  return `${browser} on ${os}`;
}
