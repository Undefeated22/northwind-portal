import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Check, Minus } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/admin/permissions";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { Badge } from "@/components/ui/badge";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Roles" };

export default async function AdminRolesPage() {
  const gate = await checkPermission("roles.manage");
  if (!gate.ok) return <Forbidden needed={gate.message} />;

  const [roles, staff] = await Promise.all([
    db.role.findMany({
      orderBy: { key: "asc" },
      select: {
        id: true, key: true, description: true,
        permissions: { select: { permission: { select: { key: true } } } },
        _count: { select: { users: true } },
      },
    }),
    db.adminUser.findMany({
      orderBy: { employeeRef: "asc" },
      select: {
        id: true, employeeRef: true, lastActiveAt: true,
        user: {
          select: {
            id: true, email: true, status: true,
            profile: { select: { displayName: true } },
            roles: { select: { role: { select: { key: true } } } },
          },
        },
      },
    }),
  ]);

  const permKeys = Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Roles and permissions</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Permissions are rows, not code, so a role can be re-scoped without a migration. Grant or revoke a
          person&apos;s role from their client page.
        </p>
      </div>

      <Section title={`Staff (${staff.length})`}>
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <ul className="divide-y divide-line">
            {staff.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[13px]">
                <div className="min-w-[200px] flex-1">
                  <Link href={`/admin/users/${s.user.id}`} className="text-accent hover:underline underline-offset-4">
                    {s.user.profile?.displayName ?? s.user.email}
                  </Link>
                  <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                    {s.employeeRef} · {s.user.email}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {s.user.roles.map((r) => r.role.key).filter((k) => k !== "CLIENT").map((k) => (
                    <Badge key={k} tone="warning">{k.toLowerCase()}</Badge>
                  ))}
                </div>
                <span className="text-[12px] text-ink-3">
                  {s.lastActiveAt ? `active ${formatRelative(s.lastActiveAt)}` : "never active"}
                </span>
                <Badge tone={s.user.status === "ACTIVE" ? "positive" : "negative"}>{s.user.status.toLowerCase()}</Badge>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Permission matrix" description="What each role can do. ADMIN holds everything.">
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="bg-sunken border-b border-line">
                  <th className="text-left label !text-[10px] px-3 py-2.5 min-w-[240px]">Permission</th>
                  {roles.map((r) => (
                    <th key={r.id} className="label !text-[10px] px-3 py-2.5 text-center">
                      {r.key.toLowerCase()}
                      <span className="block text-ink-4 normal-case tracking-normal font-normal">{r._count.users}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {permKeys.map((key) => (
                  <tr key={key} className="border-b border-line last:border-0 hover:bg-sunken/50">
                    <td className="px-3 py-2">
                      <span className="font-[family-name:var(--font-mono)] text-ink">{key}</span>
                      <span className="block text-[11px] text-ink-3">{PERMISSIONS[key]}</span>
                    </td>
                    {roles.map((r) => {
                      const has = r.permissions.some((p) => p.permission.key === key);
                      return (
                        <td key={r.id} className="px-3 py-2 text-center">
                          {/* Shape, not just hue. A green dot against a grey one
                              is the same dot to a colour-blind reader, and this
                              table is how someone checks who can move money.
                              AGENTS.md: never colour-alone. */}
                          {has ? (
                            <Check className="inline-block size-3.5 text-pos" role="img" aria-label="granted" />
                          ) : (
                            <Minus className="inline-block size-3.5 text-ink-4" role="img" aria-label="not granted" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Section>

      <div className="flex gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 shadow-e1">
        <ShieldCheck className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
        <p className="text-[12.5px] text-ink-2 leading-relaxed">
          No single role can approve a large withdrawal twice — the second approval must come from a different
          person, and that is enforced server-side rather than by hiding a button.
        </p>
      </div>
    </div>
  );
}
