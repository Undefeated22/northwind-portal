/**
 * Channel constants, deliberately in their own module with NO server imports.
 *
 * These are needed by client components (the filter chips, the item icons) and
 * by server ones (the queries). Keeping them next to the Prisma queries meant a
 * client component importing `CHANNEL_LABEL` also pulled in `lib/db`, the Prisma
 * client and the `pg` driver, and the build failed trying to bundle a database
 * driver for the browser.
 *
 * TypeScript cannot catch that — only the bundler can. Shared constants live
 * here; anything touching the database stays in queries.ts.
 */
export const CHANNELS = [
  "TRADING", "FUNDING", "SECURITY", "PROMOTION", "COMPETITION", "REWARD", "SYSTEM",
] as const;

export type Channel = (typeof CHANNELS)[number];

export const CHANNEL_LABEL: Record<Channel, string> = {
  TRADING: "Trading",
  FUNDING: "Funding",
  SECURITY: "Security",
  PROMOTION: "Promotions",
  COMPETITION: "Competitions",
  REWARD: "Rewards",
  SYSTEM: "System",
};

export type NotificationView = {
  id: string;
  channel: Channel;
  title: string;
  body: string;
  actionUrl: string | null;
  readAt: Date | null;
  createdAt: Date;
};

const isChannel = (v: string): v is Channel => (CHANNELS as readonly string[]).includes(v);

export const parseChannel = (v: string | undefined): Channel | null =>
  v && isChannel(v) ? v : null;
