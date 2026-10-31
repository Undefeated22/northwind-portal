"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, BadgeCheck, Wallet, ListOrdered, Copy,
  Gift, LifeBuoy, ScrollText, ShieldCheck, ChartSpline,
} from "lucide-react";
import type { AdminNavItem, AdminIconName } from "@/lib/admin/nav";
import { cn } from "@/lib/cn";

/** The registry lives on the client, so only a string crosses the boundary. */
const ICONS: Record<AdminIconName, typeof Users> = {
  dashboard: LayoutDashboard,
  users: Users,
  verification: BadgeCheck,
  funding: Wallet,
  trading: ListOrdered,
  copy: Copy,
  content: Gift,
  analytics: ChartSpline,
  support: LifeBuoy,
  audit: ScrollText,
  roles: ShieldCheck,
};

export function AdminNavLink({ item }: { item: AdminNavItem }) {
  const pathname = usePathname();
  const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
  const Icon = ICONS[item.icon];

  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-2.5 h-8 px-2.5 rounded-control text-[13.5px] transition-colors",
        active ? "bg-accent-soft text-accent font-medium" : "text-ink-2 hover:bg-sunken hover:text-ink",
      )}
    >
      <Icon className={cn("size-4", active ? "text-accent" : "text-ink-3")} strokeWidth={1.9} aria-hidden />
      {item.label}
    </Link>
  );
}
