import type { Metadata } from "next";
import { ScrollText } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { EmptyState } from "@/components/ui/states";
import { Forbidden } from "@/components/admin/forbidden";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Audit log" };

const TONE = (action: string) =>
  /reject|suspend|revoked|cancel/.test(action) ? "negative"
  : /approve|granted|released|activated/.test(action) ? "positive"
  : "neutral";

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const gate = await checkPermission("audit.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.trim();

  const rows = await db.auditLog.findMany({
    where: q ? { OR: [{ action: { contains: q } }, { entityType: { contains: q } }, { entityId: { contains: q } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true, action: true, entityType: true, entityId: true,
      before: true, after: true, ip: true, createdAt: true,
      actor: { select: { email: true, profile: { select: { displayName: true } } } },
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Audit log</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Append-only. Every row is written inside the transaction that made the change, so a change that could
          not be audited never committed.
        </p>
      </div>

      <form className="flex gap-2" action="/admin/audit">
        <input
          type="search" name="q" defaultValue={q}
          placeholder="Filter by action, entity type or id"
          aria-label="Filter the audit log"
          className="h-[var(--control-h)] px-3 rounded-[6px] border border-line bg-surface text-[13.5px] text-ink outline-none placeholder:text-ink-4 focus:border-accent w-full max-w-[380px]"
        />
      </form>

      {rows.length ? (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr className="bg-sunken border-b border-line">
                  <th className="text-left label !text-[10px] px-3 py-2.5">When</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Actor</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Action</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Entity</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">Change</th>
                  <th className="text-left label !text-[10px] px-3 py-2.5">IP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 hover:bg-sunken/50">
                    <td className="px-3 py-2 font-[family-name:var(--font-mono)] tabular-nums text-ink-3 whitespace-nowrap">
                      {formatDateTime(r.createdAt)}
                    </td>
                    <td className="px-3 py-2 text-ink-2 whitespace-nowrap">
                      {r.actor?.profile?.displayName ?? r.actor?.email ?? <span className="text-ink-4">system</span>}
                    </td>
                    <td className="px-3 py-2"><Badge tone={TONE(r.action)}>{r.action}</Badge></td>
                    <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-ink-3 whitespace-nowrap">
                      {r.entityType}
                      <span className="text-ink-4"> · {r.entityId.slice(-10)}</span>
                    </td>
                    <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-[11px] text-ink-3 max-w-[280px] truncate">
                      {r.after ? JSON.stringify(r.after) : "—"}
                    </td>
                    <td className="px-3 py-2 font-[family-name:var(--font-mono)] text-ink-4">{r.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1">
          <EmptyState
            variant={q ? "filtered" : "empty"}
            icon={ScrollText}
            title={q ? "Nothing matches that filter" : "No audit entries yet"}
            description={q ? "Try a broader term." : "Staff actions will be recorded here as they happen."}
          />
        </div>
      )}
    </div>
  );
}
