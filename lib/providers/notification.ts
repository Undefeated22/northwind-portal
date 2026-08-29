/**
 * NotificationProvider - the one way the portal tells a user something happened.
 * The mock delivers in-app (an in-memory inbox) and *logs* every other channel.
 *
 * A REAL implementation differs in ways the interface leaves room for:
 *  - Each channel becomes its own transport (SES/Postmark for email, a gateway for
 *    SMS, APNs/FCM for push) behind the same `DeliveryAttempt` result, with the
 *    transport credentials resolved from a secret store, never passed in here.
 *  - The inbox moves to Postgres, `list` becomes a keyset query, and `unreadCount`
 *    a partial index rather than a scan.
 *  - Delivery is queued and retried out-of-band: `send` returns once the job is
 *    durably enqueued, so callers must already treat `DeliveryAttempt.status` as
 *    non-final.
 *  - `idempotencyKey` is enforced by a unique constraint, not a Map, so a retried
 *    webhook cannot double-send across processes.
 *  - Recipient addresses live on the user record and are resolved server-side.
 *    They are deliberately absent from `NotificationInput`: a caller can address a
 *    user, never an arbitrary mailbox or phone number.
 *  - Channel opt-outs and quiet hours are applied before dispatch, and the mock's
 *    seeded inbox disappears.
 */

/** Local marker so every returned record states, in its type, that it is fabricated. */
// marker lives in ./simulated.ts so one badge helper covers all seven providers
import type { Simulated as Sim } from "./simulated";
import { beforeCursor, decodeCursor, encodeCursor } from "./paging";

export type NotificationChannel = "in_app" | "email" | "sms" | "push";

export type NotificationCategory =
  | "funding"
  | "account"
  | "trading"
  | "verification"
  | "security"
  | "promotion"
  | "system";

export type NotificationPriority = "low" | "normal" | "high";

export type NotificationInput = {
  category: NotificationCategory;
  title: string;
  body: string;
  /** In-app deep link. An app-relative path, never an absolute URL. */
  href?: string;
  priority?: NotificationPriority;
  /** Channels to attempt. Defaults to `["in_app"]`. */
  channels?: readonly NotificationChannel[];
  /**
   * Dedupe key scoped to the user. Sending the same key twice is a no-op and
   * returns the original notification with `deduped: true`.
   */
  idempotencyKey?: string;
};

export type DeliveryStatus =
  /** Handed to the user's inbox. */
  | "delivered"
  /** Mock only: written to the log because no transport is bound. */
  | "logged"
  /** Suppressed by opt-out, quiet hours, or a missing address. */
  | "skipped"
  | "failed";

export type DeliveryAttempt = Sim & {
  channel: NotificationChannel;
  status: DeliveryStatus;
  /** Human-readable reason. Never contains the body or a recipient address. */
  detail: string;
};

export type Notification = Sim &
  Omit<NotificationInput, "channels"> & {
    id: string;
    userId: string;
    /** ISO-8601, UTC. */
    createdAt: string;
    readAt: string | null;
    delivery: readonly DeliveryAttempt[];
  };

export type SendResult = Sim & {
  notification: Notification;
  /** True when `idempotencyKey` matched an earlier send and nothing new happened. */
  deduped: boolean;
};

export type BulkSendResult = Sim & {
  results: readonly SendResult[];
  sent: number;
  deduped: number;
};

export type NotificationFilter = {
  unreadOnly?: boolean;
  categories?: readonly NotificationCategory[];
  /**
   * Opaque keyset cursor. Pass back verbatim; never parse or construct one.
   * It was previously a bare `createdAt` compared with a strict `<`, so two
   * notifications sharing a timestamp lost the tie-mate on EVERY page -- silent
   * row loss in the inbox that drives the unread badge.
   */
  cursor?: string;
  limit?: number;
};

export type NotificationPage = Sim & {
  items: readonly Notification[];
  /** Unread total for the whole inbox, not just this page. This drives the bell badge. */
  unreadCount: number;
  /** Pass back as `filter.cursor` for the next page; `null` when exhausted. */
  nextCursor: string | null;
};

export interface NotificationProvider {
  /** Delivers one notification to one user. Idempotent when `idempotencyKey` is set. */
  send(userId: string, notification: NotificationInput): Promise<SendResult>;
  /** Same payload to many users. A per-user dedupe does not abort the batch. */
  sendBulk(userIds: readonly string[], notification: NotificationInput): Promise<BulkSendResult>;
  /**
   * Marks notifications read. Unknown ids, ids already read, and ids belonging to
   * another user are ignored rather than throwing. Returns how many rows changed.
   */
  markRead(userId: string, ids: readonly string[] | "all"): Promise<number>;
  /** The user's inbox, newest first. */
  list(userId: string, filter?: NotificationFilter): Promise<NotificationPage>;
}

// ---------------------------------------------------------------------------
// Mock implementation
// ---------------------------------------------------------------------------

/**
 * A fixed instant, not `Date.now()`. Evaluating it at module scope is safe because
 * it is a constant: server and client renders of the same call sequence agree.
 */
const MOCK_EPOCH_MS = Date.UTC(2026, 7, 27, 9, 0, 0);

/** Monotonic, deterministic, distinct per call. Stands in for the database clock. */
function tickingClock(startMs: number, stepMs = 1000): () => string {
  let t = startMs;
  return () => {
    const at = t;
    t += stepMs;
    return new Date(at).toISOString();
  };
}

export type MockNotificationOptions = {
  /** Override the clock. Must stay deterministic if the output is server-rendered. */
  clock?: () => string;
  /** Where non-in-app channels are logged. */
  log?: (line: string) => void;
  /** Seed a small fixture inbox the first time a user is touched. Mock-only. */
  seed?: boolean;
};

const SEEDED: readonly Omit<Notification, "userId">[] = [
  {
    isSimulated: true, id: "seed-1", category: "funding",
    title: "Deposit settled", body: "5,000.00 USDT credited via TRC20.",
    href: "/app/funding/history", priority: "normal",
    createdAt: "2026-08-26T12:41:00.000Z", readAt: "2026-08-26T13:02:00.000Z",
    delivery: [{ isSimulated: true, channel: "in_app", status: "delivered", detail: "in-app inbox" }],
  },
  {
    isSimulated: true, id: "seed-2", category: "verification",
    title: "Identity document required", body: "Step 2 of 5 is still outstanding.",
    href: "/app/verify", priority: "high",
    createdAt: "2026-08-26T16:20:00.000Z", readAt: null,
    delivery: [{ isSimulated: true, channel: "in_app", status: "delivered", detail: "in-app inbox" }],
  },
  {
    isSimulated: true, id: "seed-3", category: "security",
    title: "New sign-in from an unrecognised device", body: "Review it if this was not you.",
    href: "/app/security", priority: "high",
    createdAt: "2026-08-27T07:05:00.000Z", readAt: null,
    delivery: [{ isSimulated: true, channel: "in_app", status: "delivered", detail: "in-app inbox" }],
  },
];

/**
 * Newest first, ties broken by id DESCENDING.
 *
 * The id tiebreak is not cosmetic. paging.ts requires rows sorted by
 * (at desc, id desc) because `beforeCursor` compares that same pair; sorting by
 * date alone leaves the order of tied rows undefined and inconsistent with the
 * cursor, so a page boundary landing inside a tie delivers a row twice or skips
 * it entirely. Two notifications written in the same millisecond is ordinary —
 * a batch fanned out from one event does it every time.
 */
const newestFirst = (a: Notification, b: Notification) =>
  Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
  (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export function createMockNotificationProvider(
  options: MockNotificationOptions = {},
): NotificationProvider {
  const clock = options.clock ?? tickingClock(MOCK_EPOCH_MS);
  const log = options.log ?? ((line: string) => console.info(line));
  const seed = options.seed ?? true;

  const inboxes = new Map<string, Notification[]>();
  /** `${userId} ${idempotencyKey}` -> notification id. */
  const dedupe = new Map<string, string>();
  let seq = 0;

  const inboxOf = (userId: string): Notification[] => {
    let inbox = inboxes.get(userId);
    if (!inbox) {
      inbox = seed ? SEEDED.map((n) => ({ ...n, userId })) : [];
      inboxes.set(userId, inbox);
    }
    return inbox;
  };

  const deliver = (
    channel: NotificationChannel,
    id: string,
    userId: string,
    category: NotificationCategory,
  ): DeliveryAttempt => {
    if (channel === "in_app") {
      return { isSimulated: true, channel, status: "delivered", detail: "in-app inbox" };
    }
    // Metadata only. Never the title, the body, or a recipient address.
    log(`[notification:mock] channel=${channel} id=${id} user=${userId} category=${category} no-transport-bound`);
    return { isSimulated: true, channel, status: "logged", detail: "no transport bound in the mock" };
  };

  const sendOne = (userId: string, input: NotificationInput): SendResult => {
    const inbox = inboxOf(userId);
    const dedupeKey =
      input.idempotencyKey === undefined ? undefined : `${userId} ${input.idempotencyKey}`;

    if (dedupeKey !== undefined) {
      const existingId = dedupe.get(dedupeKey);
      const existing = existingId === undefined ? undefined : inbox.find((n) => n.id === existingId);
      if (existing) return { isSimulated: true, notification: existing, deduped: true };
    }

    const id = `ntf-${++seq}`;
    const channels: readonly NotificationChannel[] = input.channels?.length
      ? input.channels
      : ["in_app"];

    const notification: Notification = {
      isSimulated: true,
      id,
      userId,
      category: input.category,
      title: input.title,
      body: input.body,
      href: input.href,
      priority: input.priority ?? "normal",
      idempotencyKey: input.idempotencyKey,
      createdAt: clock(),
      readAt: null,
      delivery: channels.map((c) => deliver(c, id, userId, input.category)),
    };

    inbox.push(notification);
    if (dedupeKey !== undefined) dedupe.set(dedupeKey, id);
    return { isSimulated: true, notification, deduped: false };
  };

  return {
    async send(userId, notification) {
      return sendOne(userId, notification);
    },

    async sendBulk(userIds, notification) {
      const results = userIds.map((u) => sendOne(u, notification));
      return {
        isSimulated: true,
        results,
        sent: results.filter((r) => !r.deduped).length,
        deduped: results.filter((r) => r.deduped).length,
      };
    },

    async markRead(userId, ids) {
      const at = clock();
      const wanted = ids === "all" ? null : new Set(ids);
      let changed = 0;
      for (const n of inboxOf(userId)) {
        if (n.readAt !== null) continue;
        if (wanted !== null && !wanted.has(n.id)) continue;
        n.readAt = at;
        changed++;
      }
      return changed;
    },

    async list(userId, filter = {}) {
      const cur = filter.cursor ? decodeCursor(filter.cursor) : undefined;
      const inbox = inboxOf(userId);

      const matched = inbox
        .filter(
          (n) =>
            (!filter.unreadOnly || n.readAt === null) &&
            (!filter.categories?.length || filter.categories.includes(n.category)) &&
            (cur === undefined || beforeCursor({ at: n.createdAt, id: n.id }, cur)),
        )
        .sort(newestFirst);

      const limit = filter.limit ?? matched.length;
      const items = matched.slice(0, Math.max(0, limit));
      const last = items[items.length - 1];
      return {
        isSimulated: true,
        items,
        unreadCount: inbox.filter((n) => n.readAt === null).length,
        nextCursor:
          last !== undefined && items.length < matched.length
            ? encodeCursor({ at: last.createdAt, id: last.id })
            : null,
      };
    },
  };
}

/** Process-wide mock. Tests should build their own with `createMockNotificationProvider`. */
export const mockNotificationProvider: NotificationProvider = createMockNotificationProvider();
