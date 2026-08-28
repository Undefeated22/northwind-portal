import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard, Wallet, ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, History, Bell,
  CandlestickChart, LineChart, Newspaper, CalendarClock, Users, Compass, UserCheck,
  FileText, Receipt, ListOrdered, Layers, SlidersHorizontal, Gift, Megaphone, Trophy,
  Download, LifeBuoy, Settings, ShieldCheck, BadgeCheck, Briefcase, PlusCircle,
} from "lucide-react";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** exact match only — for index routes that would otherwise match every child */
  exact?: boolean;
  badge?: "count" | "new";
  /** shown in the command palette; falls back to label */
  keywords?: string[];
};

export type NavGroup = { id: string; label: string; icon: LucideIcon; items: NavItem[] };

/**
 * Single source of truth. The side rail, the command palette and the mobile
 * More sheet all read from here — a route is added in exactly one place.
 */
export const NAV: NavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
    items: [{ label: "Dashboard", href: "/app", icon: LayoutDashboard, exact: true, keywords: ["home", "summary", "balance"] }],
  },
  {
    id: "accounts",
    label: "Accounts",
    icon: Briefcase,
    items: [
      { label: "All accounts", href: "/app/accounts", icon: Briefcase, exact: true, keywords: ["trading account", "live", "demo"] },
      { label: "Open an account", href: "/app/accounts/new", icon: PlusCircle, keywords: ["new", "live account", "onboarding"] },
    ],
  },
  {
    id: "funding",
    label: "Funding",
    icon: Wallet,
    items: [
      { label: "Deposit", href: "/app/funding/deposit", icon: ArrowDownToLine, keywords: ["fund", "usdt", "usdc", "btc", "eth", "top up"] },
      { label: "Withdraw", href: "/app/funding/withdraw", icon: ArrowUpFromLine, keywords: ["cash out", "payout"] },
      { label: "Transfer", href: "/app/funding/transfer", icon: ArrowLeftRight, keywords: ["internal", "move funds"] },
      { label: "History", href: "/app/funding/history", icon: History, keywords: ["deposits", "withdrawals", "transfers"] },
    ],
  },
  {
    id: "tools",
    label: "Trading tools",
    icon: CandlestickChart,
    items: [
      { label: "Web Trader", href: "/app/tools/web-trader", icon: CandlestickChart, keywords: ["terminal", "chart", "order", "trade"] },
      { label: "Trading Central", href: "/app/tools/trading-central", icon: LineChart, keywords: ["analyst", "research", "ideas"] },
      { label: "HUBx", href: "/app/tools/hubx", icon: Newspaper, keywords: ["hub", "integration"] },
      { label: "Acuity", href: "/app/tools/acuity", icon: CalendarClock, keywords: ["analysis", "news", "calendar", "signals"] },
    ],
  },
  {
    id: "copy",
    label: "Copy trading",
    icon: Users,
    items: [
      { label: "Discover", href: "/app/copy/discover", icon: Compass, keywords: ["providers", "strategies", "marketplace", "leaderboard"] },
      { label: "Following", href: "/app/copy/following", icon: UserCheck, keywords: ["my providers", "subscriptions"] },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    icon: FileText,
    items: [
      { label: "Transactions", href: "/app/reports/transactions", icon: Receipt, keywords: ["ledger", "statement", "csv"] },
      { label: "Orders", href: "/app/reports/orders", icon: ListOrdered, keywords: ["open", "closed", "pending"] },
      { label: "Positions", href: "/app/reports/positions", icon: Layers, keywords: ["exposure", "margin", "floating"] },
      { label: "Leverage requests", href: "/app/reports/leverage", icon: SlidersHorizontal, keywords: ["change leverage"] },
    ],
  },
  {
    id: "rewards",
    label: "Rewards",
    icon: Gift,
    items: [
      { label: "Rewards", href: "/app/rewards", icon: Gift, exact: true, keywords: ["points", "catalogue", "redeem", "coupons"] },
      { label: "Promotions", href: "/app/promotions", icon: Megaphone, keywords: ["offers", "campaigns", "bonus"] },
      { label: "Competitions", href: "/app/competitions", icon: Trophy, keywords: ["contest", "leaderboard", "prizes"] },
    ],
  },
];

/** Pinned low in the rail — occasional destinations, not daily work. */
export const UTILITY: NavItem[] = [
  { label: "Notifications", href: "/app/notifications", icon: Bell, keywords: ["alerts", "inbox", "unread"] },
  { label: "Verification", href: "/app/verify", icon: BadgeCheck, keywords: ["kyc", "identity", "documents"] },
  { label: "Downloads", href: "/app/downloads", icon: Download, keywords: ["mt4", "mt5", "mobile app", "desktop"] },
  { label: "Support", href: "/app/support", icon: LifeBuoy, keywords: ["help", "ticket", "contact", "chat"] },
  { label: "Security", href: "/app/security", icon: ShieldCheck, keywords: ["password", "2fa", "sessions", "devices"] },
  { label: "Settings", href: "/app/settings", icon: Settings, keywords: ["profile", "preferences", "language", "timezone"] },
];

/** Chosen by frequency of use, not by mirroring the desktop rail. */
export const MOBILE_TABS: NavItem[] = [
  { label: "Home", href: "/app", icon: LayoutDashboard, exact: true },
  { label: "Markets", href: "/app/tools/acuity", icon: LineChart },
  { label: "Trade", href: "/app/tools/web-trader", icon: CandlestickChart },
  { label: "Portfolio", href: "/app/accounts", icon: Briefcase },
];

export const ALL_ITEMS: NavItem[] = [...NAV.flatMap((g) => g.items), ...UTILITY];

export function isActive(pathname: string, item: Pick<NavItem, "href" | "exact">) {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
}
