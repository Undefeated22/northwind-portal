import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Ban, CircleCheck, Coins } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { setUserStatus } from "@/lib/admin/actions";
import { ActionButton } from "@/components/admin/action-button";
import { PointsAdjuster } from "@/components/admin/points-adjuster";
import { RoleToggles } from "@/components/admin/role-toggles";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { StatTile } from "@/components/data/figures";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { formatAmount, formatDateTime, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Client" };

export default async function AdminUserPage({ params }: PageProps<"/admin/users/[id]">) {
  const [gate, { id }] = await Promise.all([checkPermission("users.read"), params]);
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const staff = gate.staff;

  const u = await db.user.findUnique({
    where: { id },
    select: {
      id: true, email: true, status: true, createdAt: true, locale: true,
      profile: { select: { displayName: true, givenName: true, familyName: true, phone: true, dateOfBirth: true, nationality: true } },
      addresses: { select: { line1: true, city: true, country: true, kind: true } },
      roles: { select: { role: { select: { key: true } } } },
      kycCases: { orderBy: { cycle: "desc" }, select: { id: true, status: true, level: true, cycle: true, decidedAt: true, riskRating: true } },
      tradingAccounts: {
        select: {
          id: true, number: true, nickname: true, kind: true, status: true, leverage: true, currency: true,
          ledgerEntries: { select: { amountMinor: true } },
          _count: { select: { orders: true, positions: true } },
        },
      },
      pointsEntries: { select: { delta: true } },
      sessions: { where: { revokedAt: null }, select: { id: true } },
      securityEvents: { orderBy: { createdAt: "desc" }, take: 8, select: { id: true, kind: true, ip: true, createdAt: true } },
      _count: { select: { tickets: true, deposits: true, withdrawals: true } },
    },
  });
  if (!u) notFound();

  // Live accounts only, matching the client's own dashboard. A demo account
  // carries a real 10,000.00 ledger credit, so summing everything showed staff
  // a balance the client does not have and cannot withdraw.
  const liveAccounts = u.tradingAccounts.filter((a) => a.kind !== "DEMO");
  const balance = liveAccounts.flatMap((a) => a.ledgerEntries).reduce((n, e) => n + e.amountMinor, 0n);
  const demoAccounts = u.tradingAccounts.length - liveAccounts.length;
  const points = u.pointsEntries.reduce((n, e) => n + e.delta, 0n);
  const roles = u.roles.map((r) => r.role.key);
  const canSuspend = staff.permissions.has("users.suspend");
  const canPoints = staff.permissions.has("points.adjust");
  const canRoles = staff.permissions.has("roles.manage");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <LinkButton href="/admin/users" variant="quiet" size="sm" className="-ml-2 mb-2">
          <ArrowLeft aria-hidden /> All clients
        </LinkButton>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
              {u.profile?.displayName ?? u.email}
            </h1>
            <p className="text-[12.5px] text-ink-3 font-[family-name:var(--font-mono)] mt-1">
              {u.email} · joined {formatRelative(u.createdAt)} · {u.sessions.length} live session{u.sessions.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone={u.status === "ACTIVE" ? "positive" : u.status === "SUSPENDED" ? "negative" : "neutral"}>
              {u.status.toLowerCase()}
            </Badge>
            {canSuspend && (
              u.status === "SUSPENDED" ? (
                <ActionButton run={async () => { "use server"; return setUserStatus(u.id, "ACTIVE"); }} variant="secondary" size="md">
                  <CircleCheck aria-hidden /> Reactivate
                </ActionButton>
              ) : (
                <ActionButton
                  run={async () => { "use server"; return setUserStatus(u.id, "SUSPENDED"); }}
                  variant="danger" size="md"
                  confirm="Suspend and revoke every session?"
                >
                  <Ban aria-hidden /> Suspend
                </ActionButton>
              )
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
        <StatTile label="Balance" value={formatAmount({ minor: balance, currency: "USD", scale: 2 })} unit="USD" caption={demoAccounts > 0 ? `from the ledger · ${demoAccounts} demo account${demoAccounts === 1 ? "" : "s"} excluded` : "from the ledger"} emphasis />
        <StatTile label="Accounts" value={String(u.tradingAccounts.length)} caption={`${u.tradingAccounts.filter((a) => a.kind === "LIVE").length} live`} />
        <StatTile label="Points" value={Number(points).toLocaleString("en-US")} caption="current balance" />
        <StatTile label="Deposits" value={String(u._count.deposits)} caption={`${u._count.withdrawals} withdrawals`} />
        <StatTile label="Tickets" value={String(u._count.tickets)} caption="lifetime" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Profile">
          <dl className="rounded-[10px] border border-line bg-surface shadow-e1 p-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
            {[
              ["Legal name", [u.profile?.givenName, u.profile?.familyName].filter(Boolean).join(" ") || "—"],
              ["Date of birth", u.profile?.dateOfBirth ? u.profile.dateOfBirth.toISOString().slice(0, 10) : "—"],
              ["Nationality", u.profile?.nationality ?? "—"],
              ["Phone", u.profile?.phone ?? "—"],
              ["Address", u.addresses[0] ? `${u.addresses[0].line1}, ${u.addresses[0].city}, ${u.addresses[0].country}` : "—"],
              ["Locale", u.locale],
            ].map(([k, v]) => (
              <div key={k as string} className="flex justify-between gap-3">
                <dt className="text-ink-3">{k as string}</dt>
                <dd className="text-ink-2 text-right truncate">{v as string}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section title="Verification history">
          <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
            {u.kycCases.length ? (
              <ul className="divide-y divide-line">
                {u.kycCases.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-2.5 text-[12.5px]">
                    <span className="text-ink-3">Cycle {c.cycle}</span>
                    <span className="text-ink-2 flex-1">
                      {c.decidedAt ? `decided ${formatRelative(c.decidedAt)}` : "not yet decided"}
                    </span>
                    {c.riskRating !== null && <span className="text-ink-3">risk {c.riskRating}</span>}
                    <Badge tone={c.status === "APPROVED" ? "positive" : c.status === "REJECTED" ? "negative" : "warning"}>
                      {c.status.toLowerCase().replace(/_/g, " ")}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : <p className="px-4 py-3 text-[13px] text-ink-3">No verification case.</p>}
          </div>
        </Section>
      </div>

      <Section title="Trading accounts">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          {u.tradingAccounts.length ? (
            <ul className="divide-y divide-line">
              {u.tradingAccounts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-4 px-4 py-2.5 text-[12.5px]">
                  <span className="text-ink font-medium min-w-[120px]">{a.nickname}</span>
                  <span className="font-[family-name:var(--font-mono)] text-ink-3">#{a.number}</span>
                  <Badge tone={a.kind === "DEMO" ? "demo" : "neutral"}>{a.kind.toLowerCase()}</Badge>
                  <span className="text-ink-3">1:{a.leverage}</span>
                  <span className="text-ink-3">{a._count.orders} orders · {a._count.positions} positions</span>
                  <span className="ml-auto font-[family-name:var(--font-mono)] tabular-nums text-ink">
                    {formatAmount({ minor: a.ledgerEntries.reduce((n, e) => n + e.amountMinor, 0n), currency: "USD", scale: 2 })} {a.currency}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-3 text-[13px] text-ink-3">No trading accounts.</p>}
        </div>
      </Section>

      {(canPoints || canRoles) && (
        <div className="grid gap-4 lg:grid-cols-2">
          {canPoints && (
            <Section title="Adjust points" description="Credits and debits are ledger rows, and the client is notified.">
              <PointsAdjuster userId={u.id} />
            </Section>
          )}
          {canRoles && (
            <Section title="Staff roles" description="Granting a role changes what this person can do in the back office.">
              <RoleToggles userId={u.id} current={roles} />
            </Section>
          )}
        </div>
      )}

      <Section title="Recent security activity">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          {u.securityEvents.length ? (
            <ul className="divide-y divide-line">
              {u.securityEvents.map((e) => (
                <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-[12.5px]">
                  <span className="text-ink-2 flex-1">{e.kind.toLowerCase().replace(/_/g, " ")}</span>
                  <span className="font-[family-name:var(--font-mono)] text-ink-4">{e.ip ?? "—"}</span>
                  <span className="text-ink-3">{formatDateTime(e.createdAt)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="px-4 py-3 text-[13px] text-ink-3">No security events.</p>}
        </div>
      </Section>
    </div>
  );
}
