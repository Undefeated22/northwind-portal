"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { MoreHorizontal, X } from "lucide-react";
import { MOBILE_TABS, NAV, UTILITY, isActive } from "@/lib/nav";
import { BrandTile } from "./brand-mark";
import { BRAND } from "@/config/brand";
import { cn } from "@/lib/cn";

/**
 * Designed for mobile, not derived from the desktop rail. Four high-frequency
 * destinations plus More — everything else lives in the sheet.
 */
export function MobileTabBar({ onOpenMore }: { onOpenMore: () => void }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-surface border-t border-line
                 pb-[env(safe-area-inset-bottom)] grid grid-cols-5"
    >
      {MOBILE_TABS.map((tab) => {
        const active = isActive(pathname, tab);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex flex-col items-center justify-center gap-1 h-14 text-[10.5px] transition-colors",
              active ? "text-accent font-semibold" : "text-ink-3 font-medium",
            )}
          >
            {/* the active tab carries a top bar and weight, not colour alone */}
            {active && <span className="absolute top-0 inset-x-5 h-[2px] rounded-b-full bg-accent" aria-hidden />}
            <span className="grid place-items-center h-6">
              <tab.icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.8} aria-hidden />
            </span>
            {tab.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={onOpenMore}
        className="flex flex-col items-center justify-center gap-1 h-14 text-[10.5px] font-medium text-ink-3"
      >
        <span className="grid place-items-center h-6">
          <MoreHorizontal className="size-[18px]" strokeWidth={1.8} aria-hidden />
        </span>
        More
      </button>
    </nav>
  );
}

export function MobileNavSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const pathname = usePathname();

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="lg:hidden fixed inset-0 z-50 bg-ink/30 dark:bg-black/60 backdrop-blur-[2px]" />
        <Dialog.Content
          className="lg:hidden fixed inset-y-0 left-0 z-50 w-[min(86vw,320px)] bg-surface border-r border-line
                     shadow-e3 flex flex-col outline-none"
        >
          <div className="h-14 shrink-0 flex items-center justify-between px-4 border-b border-line">
            <Dialog.Title className="flex items-center gap-2.5">
              <BrandTile size="sm" />
              <span className="text-[14px] font-semibold tracking-[-0.01em] font-[family-name:var(--font-display)]">{BRAND.short}</span>
            </Dialog.Title>
            <Dialog.Close className="grid place-items-center size-8 rounded-control text-ink-3 hover:bg-sunken" aria-label="Close">
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-3">
            {NAV.map((group) => (
              <div key={group.id}>
                <p className="label px-2.5 pb-1">{group.label}</p>
                <div className="flex flex-col gap-0.5">
                  {group.items.map((item) => {
                    const active = isActive(pathname, item);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => onOpenChange(false)}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 h-9 px-2.5 rounded-control text-[13.5px]",
                          active ? "bg-accent-soft text-accent font-medium" : "text-ink-2",
                        )}
                      >
                        <item.icon className={cn("size-4", active ? "text-accent" : "text-ink-3")} aria-hidden />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="pt-2 border-t border-line">
              <p className="label px-2.5 pb-1">Account</p>
              <div className="flex flex-col gap-0.5">
                {UTILITY.map((item) => {
                  const active = isActive(pathname, item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => onOpenChange(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-2.5 h-9 px-2.5 rounded-control text-[13.5px]",
                        active ? "bg-accent-soft text-accent font-medium" : "text-ink-2",
                      )}
                    >
                      <item.icon className={cn("size-4", active ? "text-accent" : "text-ink-3")} aria-hidden />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
