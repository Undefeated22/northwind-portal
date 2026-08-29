import type { Metadata } from "next";
import { LifeBuoy, MessageSquare, BookOpen, Mail, Clock } from "lucide-react";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";
import { BRAND } from "@/config/brand";
import { PageHeader, Section } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { NewTicketButton, TicketReply } from "@/components/domain/support-controls";
import { EmptyState } from "@/components/ui/states";
import { formatRelative, formatDateTime } from "@/lib/format";
import { SupportChat } from "@/components/domain/support-chat";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Support" };

const STATUS_TONE = {
  OPEN: "accent", IN_PROGRESS: "warning", WAITING_ON_CLIENT: "warning",
  RESOLVED: "positive", CLOSED: "neutral",
} as const;

const PRIORITY_TONE = { LOW: "neutral", NORMAL: "neutral", HIGH: "warning", URGENT: "negative" } as const;

/**
 * Each card either goes somewhere or says why it does not.
 *
 * All three CTAs used to be bare buttons with no handler: "Start chat" opened
 * nothing, "Browse" went nowhere, "Compose" composed nothing. Two of them had
 * real destinations available all along.
 */
const CHANNELS = [
  {
    icon: BookOpen, title: "Help centre",
    body: "Guides for funding, verification and platforms",
    cta: "Browse", href: "/faq",
  },
  {
    icon: Mail, title: "Email",
    body: BRAND.supportEmail,
    cta: "Compose", href: `mailto:${BRAND.supportEmail}`,
  },
  {
    icon: MessageSquare, title: "Chat",
    // Not "Live chat": there is no presence signal behind that word, and a
    // green light nobody is standing under is the thing this codebase removes.
    body: "Answered by the same team as every ticket, in the same queue",
    cta: null, href: null, chat: true,
  },
];

export default async function SupportPage() {
  const user = await requireUser();
  const tickets = await db.supportTicket.findMany({
    where: { userId: user.id },
    orderBy: [{ closedAt: "asc" }, { createdAt: "desc" }],
    select: {
      id: true, reference: true, subject: true, category: true, priority: true,
      status: true, createdAt: true, closedAt: true,
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, body: true, isStaff: true, createdAt: true },
      },
    },
  });

  const open = tickets.filter((t) => !t.closedAt);
  const closed = tickets.filter((t) => t.closedAt);

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Support"
        description="Open a conversation, or pick up one already in progress."
        actions={<NewTicketButton />}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {CHANNELS.map((c) => (
          <div key={c.title} className="rounded-[10px] border border-line bg-surface shadow-e1 p-4 flex flex-col gap-2">
            <c.icon className="size-5 text-accent" aria-hidden />
            <p className="text-[14px] font-semibold text-ink">{c.title}</p>
            <p className="text-[12.5px] text-ink-3 leading-relaxed">{c.body}</p>
            {c.cta && c.href && (
              <LinkButton
                href={c.href}
                variant="secondary"
                size="sm"
                className="mt-1 w-fit"
              >
                {c.cta}
              </LinkButton>
            )}
            {"chat" in c && c.chat && <SupportChat />}
          </div>
        ))}
      </div>

      <Section title={open.length ? `Open tickets (${open.length})` : "Tickets"}>
        {tickets.length ? (
          <ul className="flex flex-col gap-3">
            {[...open, ...closed].map((t) => (
              <li key={t.id} className="rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-line">
                  <div className="min-w-[220px] flex-1">
                    <p className="text-[14px] font-medium text-ink">{t.subject}</p>
                    <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                      {t.reference} · {t.category} · opened {formatRelative(t.createdAt)}
                    </p>
                  </div>
                  <Badge tone={PRIORITY_TONE[t.priority as keyof typeof PRIORITY_TONE]}>{t.priority.toLowerCase()}</Badge>
                  <Badge tone={STATUS_TONE[t.status as keyof typeof STATUS_TONE]}>
                    {t.status.toLowerCase().replace(/_/g, " ")}
                  </Badge>
                </div>

                {/* The whole thread, not a status you have to email about. */}
                <ol className="p-4 flex flex-col gap-3">
                  {t.messages.map((m) => (
                    <li
                      key={m.id}
                      className={cn(
                        "rounded-[8px] px-3.5 py-2.5 max-w-[85%]",
                        m.isStaff ? "bg-sunken border border-line" : "bg-accent-soft ml-auto",
                      )}
                    >
                      <p className="text-[11px] text-ink-3 mb-1">
                        {m.isStaff ? "Support" : "You"} · {formatDateTime(m.createdAt, user.timezone)}
                      </p>
                      <p className="text-[13px] text-ink-2 leading-relaxed">{m.body}</p>
                    </li>
                  ))}
                </ol>

                {!t.closedAt && (
                  <div className="px-4 pb-4">
                    <TicketReply ticketId={t.id} />
                  </div>
                )}
                {t.closedAt && (
                  <p className="px-4 pb-3 flex items-center gap-1.5 text-[12px] text-ink-3">
                    <Clock className="size-3.5" aria-hidden /> Closed {formatRelative(t.closedAt)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-[10px] border border-line bg-surface shadow-e1">
            <EmptyState
              icon={LifeBuoy}
              title="No tickets yet"
              description="Start a conversation and it will be tracked here with its full history."
              action={<NewTicketButton />}
            />
          </div>
        )}
      </Section>
    </div>
  );
}
