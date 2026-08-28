import type { PermissionKey } from "./permissions";

/**
 * Icons are named, not imported here.
 *
 * This module is read by a SERVER component that hands items to a CLIENT one,
 * and a Lucide icon is a function — functions cannot cross that boundary. The
 * client resolves the name against its own registry. Same reason `ColumnMeta`
 * and `ValueFormat` exist.
 */
export type AdminIconName =
  | "dashboard" | "users" | "verification" | "funding"
  | "trading" | "copy" | "content" | "support" | "audit" | "roles" | "analytics";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: AdminIconName;
  /** Hidden entirely when the staff member lacks this. */
  permission: PermissionKey;
  exact?: boolean;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { label: "Overview", href: "/admin", icon: "dashboard", permission: "analytics.read", exact: true },
  { label: "Clients", href: "/admin/users", icon: "users", permission: "users.read" },
  { label: "Verification", href: "/admin/kyc", icon: "verification", permission: "kyc.read" },
  { label: "Funding", href: "/admin/funding", icon: "funding", permission: "funding.read" },
  { label: "Trading", href: "/admin/trading", icon: "trading", permission: "trading.read" },
  { label: "Copy trading", href: "/admin/copy", icon: "copy", permission: "trading.read" },
  { label: "Content", href: "/admin/content", icon: "content", permission: "content.read" },
  { label: "Charts & metrics", href: "/admin/analytics", icon: "analytics", permission: "content.read" },
  { label: "Support", href: "/admin/support", icon: "support", permission: "support.read" },
  { label: "Audit log", href: "/admin/audit", icon: "audit", permission: "audit.read" },
  { label: "Roles", href: "/admin/roles", icon: "roles", permission: "roles.manage" },
];
