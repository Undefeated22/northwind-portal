"use client";

import * as React from "react";
import Link from "next/link";
import { Search, Bell, Globe, Sun, Moon, LogOut, User, ShieldCheck, FileText, Settings, Gem, Menu as MenuIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { BrandMark } from "./brand-mark";
import { BRAND } from "@/config/brand";
import { useUser } from "@/lib/auth/user-context";
import { signOut } from "@/app/(auth)/actions";
import { Menu, MenuTrigger, MenuContent, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { Badge } from "@/components/ui/badge";
import { formatCompact } from "@/lib/format";

export function TopBar({ onOpenSearch, onOpenMobileNav }: { onOpenSearch: () => void; onOpenMobileNav: () => void }) {
  const { theme, setTheme } = useTheme();
  const user = useUser();
  const initials = user.name.split(" ").map((p) => p[0]).join("").slice(0, 2);

  return (
    <header className="h-14 shrink-0 flex items-center gap-2 px-3 sm:px-4 bg-surface border-b border-line">
      <button
        type="button"
        onClick={onOpenMobileNav}
        aria-label="Open navigation"
        className="lg:hidden grid place-items-center size-9 rounded-[6px] text-ink-2 hover:bg-sunken"
      >
        <MenuIcon className="size-[18px]" aria-hidden />
      </button>

      <Link href="/app" className="flex items-center gap-2.5 pr-2 group">
        <BrandMark className="size-[22px] text-accent" />
        <span className="hidden sm:flex flex-col leading-none">
          <span className="text-[14px] font-semibold tracking-[-0.01em] text-ink font-[family-name:var(--font-display)]">
            {BRAND.short}
          </span>
          <span className="text-[10px] text-ink-4 tracking-wide">{BRAND.tagline}</span>
        </span>
      </Link>

      {/* command palette trigger — the search field IS the palette, not a second system */}
      <button
        type="button"
        onClick={onOpenSearch}
        className="ml-2 hidden md:flex items-center gap-2 h-9 w-full max-w-[380px] px-3 rounded-[6px]
                   border border-line bg-sunken text-ink-4 hover:border-line-2 hover:text-ink-3
                   transition-colors duration-[120ms] text-left"
      >
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="text-[13px] flex-1">Search or jump to…</span>
        <kbd className="text-[10.5px] font-[family-name:var(--font-mono)] border border-line-2 rounded px-1.5 py-0.5">⌘K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search"
          className="md:hidden grid place-items-center size-9 rounded-[6px] text-ink-2 hover:bg-sunken"
        >
          <Search className="size-[18px]" aria-hidden />
        </button>

        <Link
          href="/app/rewards"
          className="hidden sm:flex items-center gap-1.5 h-9 px-2.5 rounded-[6px] text-ink-2 hover:bg-sunken transition-colors"
          title="Reward points"
        >
          <Gem className="size-4 text-accent" aria-hidden />
          <span className="text-[13px] font-medium font-[family-name:var(--font-mono)] tabular-nums">
            {formatCompact(user.points)}
          </span>
        </Link>

        <Link
          href="/app/support"
          className="relative grid place-items-center size-9 rounded-[6px] text-ink-2 hover:bg-sunken transition-colors"
          aria-label={`Notifications, ${user.unreadNotifications} unread`}
        >
          <Bell className="size-[18px]" aria-hidden />
          {user.unreadNotifications > 0 && (
            <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-accent ring-2 ring-surface" aria-hidden />
          )}
        </Link>

        <button
          type="button"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          aria-label="Toggle theme"
          className="grid place-items-center size-9 rounded-[6px] text-ink-2 hover:bg-sunken transition-colors"
        >
          {/* CSS decides which icon shows, so there is no hydration mismatch to
              guard against and no mounted flag to track. */}
          <Sun className="size-[18px] hidden dark:block" aria-hidden />
          <Moon className="size-[18px] block dark:hidden" aria-hidden />
        </button>

        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              className="ml-1 flex items-center gap-2 h-9 pl-1 pr-2 rounded-[6px] hover:bg-sunken transition-colors outline-none"
              aria-label="Account menu"
            >
              <span className="grid place-items-center size-7 rounded-full bg-accent-soft text-accent text-[11px] font-semibold">
                {initials}
              </span>
              <span className="hidden lg:block text-[13px] text-ink-2 max-w-[120px] truncate">{user.name}</span>
            </button>
          </MenuTrigger>
          <MenuContent>
            <div className="px-2 py-2">
              <p className="text-[13.5px] font-medium text-ink truncate">{user.name}</p>
              <p className="text-[12px] text-ink-3 truncate">{user.email}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <Badge tone={user.kycStatus === "approved" ? "positive" : "warning"}>
                  {user.kycStatus === "approved" ? "Verified" : "Unverified"}
                </Badge>
                <Badge tone="demo">Demo</Badge>
              </div>
            </div>
            <MenuSeparator />
            <MenuItem asChild><Link href="/app/settings"><User aria-hidden /> Profile</Link></MenuItem>
            <MenuItem asChild><Link href="/app/verify"><ShieldCheck aria-hidden /> Verification</Link></MenuItem>
            <MenuItem asChild><Link href="/app/security"><FileText aria-hidden /> Security &amp; documents</Link></MenuItem>
            <MenuItem asChild><Link href="/app/settings"><Settings aria-hidden /> Settings</Link></MenuItem>
            <MenuItem><Globe aria-hidden /> Language · English</MenuItem>

            <MenuSeparator />
            <MenuItem tone="danger" onSelect={() => { void signOut(); }}>
              <LogOut aria-hidden /> Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
}
