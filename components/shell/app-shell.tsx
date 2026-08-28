"use client";

import * as React from "react";
import { SideRail } from "./side-rail";
import { TopBar } from "./top-bar";
import { CommandPalette } from "./command-palette";
import { MobileTabBar, MobileNavSheet } from "./mobile-nav";
import { VerificationBar } from "@/components/domain/verification-status";
import { SupportLauncher } from "@/components/domain/support-launcher";
import { UserProvider } from "@/lib/auth/user-context";
import { usePersistentState } from "@/lib/use-persistent-state";
import type { CurrentUser, KycStepView } from "@/lib/auth/dal";
import type { NotificationView } from "@/lib/notifications/channels";

export function AppShell({
  user, kyc, notifications, unread, children,
}: {
  user: CurrentUser;
  kyc: { done: number; total: number; next: KycStepView | null } | null;
  notifications: NotificationView[];
  unread: number;
  children: React.ReactNode;
}) {
  const [rail, setRail] = usePersistentState<"expanded" | "collapsed">(
    "helix-rail",
    "expanded",
    (v): v is "expanded" | "collapsed" => v === "expanded" || v === "collapsed",
  );
  const [search, setSearch] = React.useState(false);
  const [mobileNav, setMobileNav] = React.useState(false);

  const collapsed = rail === "collapsed";
  const toggleRail = React.useCallback(
    () => setRail(collapsed ? "expanded" : "collapsed"),
    [collapsed, setRail],
  );

  return (
    <UserProvider user={user}>
    <div className="h-dvh flex flex-col overflow-hidden bg-canvas">
      <TopBar
        onOpenSearch={() => setSearch(true)}
        onOpenMobileNav={() => setMobileNav(true)}
        notifications={notifications}
        unread={unread}
      />

      <div className="flex-1 flex min-h-0">
        <aside className="hidden lg:block shrink-0">
          <SideRail collapsed={collapsed} onToggle={toggleRail} />
        </aside>

        <div className="flex-1 flex flex-col min-w-0">
          {kyc && (
            <VerificationBar
              kycStatus={user.kycStatus}
              done={kyc.done}
              total={kyc.total}
              next={kyc.next}
            />
          )}
          <main className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-5 sm:py-7 pb-24 lg:pb-10">
              {children}
            </div>
          </main>
        </div>
      </div>

      <MobileTabBar onOpenMore={() => setMobileNav(true)} />
      <MobileNavSheet open={mobileNav} onOpenChange={setMobileNav} />
      <CommandPalette open={search} onOpenChange={setSearch} />
      <SupportLauncher />
    </div>
    </UserProvider>
  );
}
