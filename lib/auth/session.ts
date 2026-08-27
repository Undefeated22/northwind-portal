import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "helix_session";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Re-issue the row's expiry when a session is more than a day into its life. */
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000;

/**
 * The cookie carries a raw random token; the database stores only its SHA-256.
 * A leaked `Session` row therefore cannot be replayed as a login — which is the
 * entire reason the column is called `tokenHash`.
 */
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function requestContext() {
  const h = await headers();
  return {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
    userAgent: h.get("user-agent") ?? null,
  };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const { ip, userAgent } = await requestContext();
  const expiresAt = new Date(Date.now() + TTL_MS);

  await db.session.create({
    data: { userId, tokenHash: digest(token), expiresAt, ip, userAgent },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // Allow http on localhost; anywhere else the cookie is https-only.
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });

  await db.securityEvent.create({
    data: { userId, kind: "LOGIN_SUCCEEDED", ip, userAgent },
  });
}

export type ActiveSession = { id: string; userId: string };

/** Reads and validates the cookie against the database. Null when not signed in. */
export async function readSession(): Promise<ActiveSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const row = await db.session.findUnique({
    where: { tokenHash: digest(token) },
    select: { id: true, userId: true, expiresAt: true, revokedAt: true, lastSeenAt: true },
  });

  if (!row || row.revokedAt || row.expiresAt <= new Date()) return null;

  // Sliding expiry, but only occasionally — a write on every request would make
  // the sessions table the hottest row in the database.
  if (Date.now() - row.lastSeenAt.getTime() > REFRESH_AFTER_MS) {
    await db.session.update({
      where: { id: row.id },
      data: { lastSeenAt: new Date(), expiresAt: new Date(Date.now() + TTL_MS) },
    });
  }

  return { id: row.id, userId: row.userId };
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;

  if (token) {
    const row = await db.session.findUnique({
      where: { tokenHash: digest(token) },
      select: { id: true, userId: true },
    });
    if (row) {
      // Revoked, not deleted: the row is the record that the session existed.
      await db.session.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
      const { ip, userAgent } = await requestContext();
      await db.securityEvent.create({
        data: { userId: row.userId, kind: "SESSION_REVOKED", ip, userAgent },
      });
    }
  }
  store.delete(SESSION_COOKIE);
}

/** Kill every other session — used after a password change or a takeover scare. */
export async function revokeOtherSessions(userId: string, keepSessionId: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, NOT: { id: keepSessionId } },
    data: { revokedAt: new Date() },
  });
}
