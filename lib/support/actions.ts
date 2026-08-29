"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";

export type SupportResult = { ok: true; reference: string } | { ok: false; error: string };

const ticket = z.object({
  subject: z.string().trim().min(5, "Give the ticket a subject").max(120),
  category: z.enum(["Funding", "Trading", "Verification", "Platform", "Other"]),
  priority: z.enum(["LOW", "NORMAL", "HIGH"]),
  body: z.string().trim().min(10, "Describe the problem in a little more detail").max(4000),
});

export async function createTicket(raw: unknown): Promise<SupportResult> {
  const { userId } = await requireSession();
  const parsed = ticket.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const t = parsed.data;

  const reference = `SUP-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  await db.supportTicket.create({
    data: {
      userId, reference, subject: t.subject, category: t.category,
      priority: t.priority, status: "OPEN",
      messages: { create: [{ body: t.body, isStaff: false, authorUserId: userId }] },
    },
  });

  revalidatePath("/app/support");
  revalidatePath("/admin/support");
  return { ok: true, reference };
}

/** Reply to your own ticket. Scoped by userId so a guessed id reaches nothing. */
export async function replyToOwnTicket(ticketId: string, body: string): Promise<SupportResult> {
  const { userId } = await requireSession();
  // Bounded and trimmed before it reaches the database. This was the one action
  // taking a raw client string with a floor but no ceiling.
  const parsed = z.string().trim().min(2, "Write a reply first.").max(4000, "Replies are limited to 4,000 characters.")
    .safeParse(body);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Write a reply first." };
  const text = parsed.data;

  const owned = await db.supportTicket.findFirst({
    where: { id: ticketId, userId, closedAt: null },
    select: { id: true, reference: true },
  });
  if (!owned) return { ok: false, error: "That ticket is not open, or is not yours." };

  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({
      data: { ticketId: owned.id, body: text, isStaff: false, authorUserId: userId },
    });
    // A client reply reopens the clock on a ticket that was waiting on them.
    await tx.supportTicket.update({
      where: { id: owned.id },
      data: { status: "OPEN" },
    });
  });

  revalidatePath("/app/support");
  revalidatePath("/admin/support");
  return { ok: true, reference: owned.reference };
}
