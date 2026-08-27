"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession } from "@/lib/auth/session";

export type AuthState = { error?: string; fieldErrors?: Record<string, string> };

const credentials = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});

const registration = credentials.extend({
  password: z.string().min(10, "Use at least 10 characters"),
  givenName: z.string().min(1, "Enter your given name"),
  familyName: z.string().min(1, "Enter your family name"),
});

/**
 * Fixed-window limiter, per IP. In-memory on purpose for now.
 *
 * Each sign-in attempt costs ~64 MB of scrypt work, so an unthrottled endpoint is
 * a memory-exhaustion vector, not just a credential-stuffing one.
 * ponytail: in-process map; move to Redis when this runs on more than one node.
 */
const attempts = new Map<string, { count: number; resetAt: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

async function rateLimit(): Promise<boolean> {
  const h = await headers();
  const key = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const now = Date.now();
  const entry = attempts.get(key);

  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  entry.count += 1;
  return entry.count <= MAX_ATTEMPTS;
}

export async function signIn(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { fieldErrors };
  }

  if (!(await rateLimit())) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }

  const user = await db.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
    select: { id: true, passwordHash: true, status: true },
  });

  // verifyPassword burns equivalent work when the user does not exist, so the
  // two cases cannot be told apart by timing. The message is identical too.
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash ?? null);
  if (!user || !ok) {
    if (user) {
      await db.securityEvent.create({ data: { userId: user.id, kind: "LOGIN_FAILED" } });
    }
    return { error: "That email and password do not match." };
  }

  if (user.status === "SUSPENDED" || user.status === "CLOSED") {
    return { error: "This account is not active. Contact support." };
  }

  await createSession(user.id);
  redirect("/app");
}

export async function register(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = registration.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
    return { fieldErrors };
  }

  if (!(await rateLimit())) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    // Deliberately not "that email is taken" — that is an account-enumeration oracle.
    return { error: "We could not create that account. Try signing in instead." };
  }

  const user = await db.user.create({
    data: {
      email,
      passwordHash: await hashPassword(parsed.data.password),
      status: "PENDING",
      profile: { create: { givenName: parsed.data.givenName, familyName: parsed.data.familyName } },
      roles: { create: { role: { connect: { key: "CLIENT" } } } },
      kycCases: {
        create: {
          status: "NOT_STARTED",
          level: "NONE",
          cycle: 1,
          steps: {
            create: [
              { key: "personal", ordinal: 0, label: "Personal details", status: "CURRENT" },
              { key: "address", ordinal: 1, label: "Residential address", status: "PENDING" },
              { key: "identity", ordinal: 2, label: "Identity document", status: "PENDING" },
              { key: "financial", ordinal: 3, label: "Financial profile", status: "PENDING" },
              { key: "suitability", ordinal: 4, label: "Suitability", status: "PENDING" },
            ],
          },
        },
      },
    },
    select: { id: true },
  });

  await createSession(user.id);
  redirect("/app/verify");
}

export async function signOut() {
  await destroySession();
  redirect("/sign-in");
}
