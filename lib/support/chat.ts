"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/dal";

export type ChatMessage = {
  id: string;
  body: string;
  isStaff: boolean;
  at: string;
  author: string | null;
};

export type ChatState = {
  reference: string;
  status: string;
  closed: boolean;
  messages: ChatMessage[];
};

export type ChatResult = { ok: true; state: ChatState } | { ok: false; error: string };

/** Chat rides on the ticket system, so ops answer it in one queue, not two. */
const CATEGORY = "Chat";

const sendSchema = z.string().trim().min(1, "Write a message first.").max(2_000, "Messages are limited to 2,000 characters.");

async function stateFor(ticketId: string, userId: string): Promise<ChatState | null> {
  const t = await db.supportTicket.findFirst({
    // Scoped by userId: a ticket id from the browser must not open someone
    // else's conversation.
    where: { id: ticketId, userId },
    select: {
      reference: true, status: true, closedAt: true,
      messages: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true, body: true, isStaff: true, createdAt: true,
          author: { select: { profile: { select: { displayName: true } } } },
        },
      },
    },
  });
  if (!t) return null;
  return {
    reference: t.reference,
    status: t.status,
    closed: t.closedAt !== null,
    messages: t.messages.map((m) => ({
      id: m.id,
      body: m.body,
      isStaff: m.isStaff,
      at: m.createdAt.toISOString(),
      author: m.isStaff ? (m.author?.profile?.displayName ?? "Support") : null,
    })),
  };
}

/**
 * Open the client's chat, resuming the open one if there is any.
 *
 * One live conversation at a time: a client who opens five chats is answered
 * five times by different people, which is worse than being answered once.
 */
export async function openChat(): Promise<ChatResult> {
  const user = await requireUser();

  const existing = await db.supportTicket.findFirst({
    where: { userId: user.id, category: CATEGORY, closedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (existing) {
    const state = await stateFor(existing.id, user.id);
    return state ? { ok: true, state } : { ok: false, error: "That conversation could not be opened." };
  }

  const reference = `CHT-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  const created = await db.supportTicket.create({
    data: {
      userId: user.id, reference, category: CATEGORY,
      subject: "Chat", priority: "NORMAL", status: "OPEN",
    },
    select: { id: true },
  });

  revalidatePath("/app/support");
  const state = await stateFor(created.id, user.id);
  return state ? { ok: true, state } : { ok: false, error: "The conversation could not be started." };
}

/** Send one message and return the whole thread, so the caller cannot drift. */
export async function sendChat(body: string): Promise<ChatResult> {
  const user = await requireUser();
  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Write a message first." };

  const ticket = await db.supportTicket.findFirst({
    where: { userId: user.id, category: CATEGORY, closedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!ticket) return { ok: false, error: "That conversation is closed. Start a new one." };

  await db.$transaction(async (tx) => {
    await tx.supportMessage.create({
      data: { ticketId: ticket.id, body: parsed.data, isStaff: false, authorUserId: user.id },
    });
    // Touching the ticket floats it up the ops queue, which is sorted by
    // updatedAt — a chat nobody sees is a chat nobody answers.
    await tx.supportTicket.update({
      where: { id: ticket.id },
      data: { status: "OPEN", updatedAt: new Date() },
    });
  });

  revalidatePath("/app/support");
  revalidatePath("/admin/support");
  const state = await stateFor(ticket.id, user.id);
  return state ? { ok: true, state } : { ok: false, error: "The message could not be sent." };
}

/** Re-read the thread. Called on an interval so a staff reply appears. */
export async function pollChat(): Promise<ChatResult> {
  const user = await requireUser();
  const ticket = await db.supportTicket.findFirst({
    where: { userId: user.id, category: CATEGORY, closedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!ticket) return { ok: false, error: "No open conversation." };
  const state = await stateFor(ticket.id, user.id);
  return state ? { ok: true, state } : { ok: false, error: "No open conversation." };
}
