import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { EmptyState } from "@/components/ui/states";
import { Forbidden } from "@/components/admin/forbidden";
import { Badge } from "@/components/ui/badge";
import { formatAmount, formatRelative } from "@/lib/format";

export const metadata: Metadata = { title: "Clients" };

const KYC_TONE = { APPROVED: "positive", IN_REVIEW: "accent", ACTION_REQUIRED: "warning", REJECTED: "negative" } as const;

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/users">) {
  const gate = await checkPermission("users.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim();

  const users = await db.user.findMany({
    where: q
      ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { profile: { displayName: { contains: q, mode: "insensitive" } } }] }
      : {},
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true, email: true, status: true, createdAt: true,
      profile: { select: { displayName: true } },
      roles: { select: { role: { select: { key: true } } } },
      kycCases: { orderBy: { cycle: "desc" }, take: 1, select: { status: true } },
      _count: { select: { tradingAccounts: true } },
      tradingAccounts: { select: { ledgerEntries: { select: { amountMinor: true } } } },
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Clients</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">Every registered client, with their verification state and balance.</p>
      </div>

      <form className="flex gap-2" action="/admin/users">
        <input
          type="search" name="q" defaultValue={q}
          placeholder="Search by name or email"
          aria-label="Search clients"
          className="h-[var(--control-h)] px-3 rounded-[6px] border border-line bg-surface text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent w-full max-w-[340px]"
        />
      </form>

      {users.length ? (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="bg-sunken border-b border-line">
                  <th className="text-left label !text-[10px] px-3 py-2.5">Client</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Status</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Verification</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Roles</th>
                  <th className="text-right label !text-[10px] px-3 py-2.5">Accounts</th>
                  <th className="text-right label !text-[10px] px-3 py-2.5">Balance</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const balance = u.tradingAccounts.flatMap((a) => a.ledgerEntries).reduce((n, e) => n + e.amountMinor, 0n);
                  const kyc = u.kycCases[0]?.status;
                  const staffRoles = u.roles.map((r) => r.role.key).filter((r) => r !== "CLIENT");
                  return (
                    <tr key={u.id} className="border-b border-line last:border-0 hover:bg-sunken/50">
                      <td className="px-3 py-2">
                        <Link href={`/admin/users/${u.id}`} className="text-accent hover:underline underline-offset-4">
                          {u.profile?.displayName ?? u.email}
                        </Link>
                        <span className="block text-[11px] text-ink-4 font-[family-name:var(--font-mono)]">{u.email}</span>
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={u.status === "ACTIVE" ? "positive" : u.status === "SUSPENDED" ? "negative" : "neutral"}>
                          {u.status.toLowerCase()}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        {kyc ? <Badge tone={KYC_TONE[kyc as keyof typeof KYC_TONE] ?? "neutral"}>{kyc.toLowerCase().replace(/_/g, " ")}</Badge>
                             : <span className="text-ink-4">—</span>}
                      </td>
                      <td className="px-3 py-2">
                        {staffRoles.length
                          ? staffRoles.map((r) => <Badge key={r} tone="warning" className="mr-1">{r.toLowerCase()}</Badge>)
                          : <span className="text-ink-4">client</span>}
                      </td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink-2">
                        {u._count.tradingAccounts}
                      </td>
                      <td className="px-3 py-2 text-right font-[family-name:var(--font-mono)] tabular-nums text-ink">
                        {formatAmount({ minor: balance, currency: "USD", scale: 2 })}
                      </td>
                      <td className="px-3 py-2 text-ink-3 whitespace-nowrap">{formatRelative(u.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1">
          <EmptyState variant={q ? "filtered" : "empty"} icon={Users}
            title={q ? "No clients match" : "No clients yet"}
            description={q ? "Try a different name or email." : "Registered clients appear here."} />
        </div>
      )}
    </div>
  );
}
