import type { Metadata } from "next";
import { LifeBuoy } from "lucide-react";
import { db } from "@/lib/db";
import { checkPermission } from "@/lib/admin/dal";
import { TicketThread } from "@/components/admin/ticket-thread";
import { Section } from "@/components/ui/page";
import { Forbidden } from "@/components/admin/forbidden";
import { EmptyState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Support" };

export default async function AdminSupportPage() {
  const gate = await checkPermission("support.read");
  if (!gate.ok) return <Forbidden needed={gate.message} />;
  const staff = gate.staff;
  const canReply = staff.permissions.has("support.reply");

  const tickets = await db.supportTicket.findMany({
    orderBy: [{ closedAt: "asc" }, { priority: "desc" }, { createdAt: "asc" }],
    take: 50,
    select: {
      id: true, reference: true, subject: true, category: true, priority: true,
      status: true, createdAt: true, closedAt: true,
      user: { select: { email: true, profile: { select: { displayName: true } } } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, body: true, isStaff: true, createdAt: true },
      },
    },
  });

  const open = tickets.filter((t) => !t.closedAt);
  const closed = tickets.filter((t) => t.closedAt);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Support</h1>
        <p className="text-[13.5px] text-ink-3 mt-1">
          Open tickets first, highest priority at the top.
          {!canReply && " Your role can read these but not reply."}
        </p>
      </div>

      <Section title={`Open (${open.length})`}>
        {open.length ? (
          <div className="flex flex-col gap-3">
            {open.map((t) => <TicketThread key={t.id} ticket={t} canReply={canReply} />)}
          </div>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState icon={LifeBuoy} title="No open tickets" description="Everything has been resolved." />
          </div>
        )}
      </Section>

      {closed.length > 0 && (
        <Section title={`Resolved (${closed.length})`}>
          <div className="flex flex-col gap-3">
            {closed.slice(0, 10).map((t) => <TicketThread key={t.id} ticket={t} canReply={false} />)}
          </div>
        </Section>
      )}
    </div>
  );
}
