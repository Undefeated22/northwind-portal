"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/cn";

export function MarketingNav({ items }: { items: readonly { label: string; href: string }[] }) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(false);
  const active = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <>
      <nav aria-label="Main" className="hidden lg:flex items-center gap-1">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            aria-current={active(i.href) ? "page" : undefined}
            className={cn(
              "px-3 h-9 inline-flex items-center rounded-control text-[13.5px] transition-colors",
              active(i.href) ? "text-ink font-medium bg-sunken" : "text-ink-2 hover:text-ink hover:bg-sunken",
            )}
          >
            {i.label}
          </Link>
        ))}
      </nav>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        className="lg:hidden order-last grid place-items-center size-9 rounded-control text-ink-2 hover:bg-sunken"
      >
        {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
      </button>

      {open && (
        <nav
          aria-label="Main"
          className="lg:hidden absolute left-0 right-0 top-16 border-b border-line bg-canvas px-5 py-3 flex flex-col gap-0.5 shadow-e2"
        >
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              onClick={() => setOpen(false)}
              className={cn(
                "h-10 px-3 inline-flex items-center rounded-control text-[14px]",
                active(i.href) ? "text-accent font-medium bg-accent-soft" : "text-ink-2",
              )}
            >
              {i.label}
            </Link>
          ))}
          <Link href="/sign-in" onClick={() => setOpen(false)} className="h-10 px-3 inline-flex items-center rounded-control text-[14px] text-ink-2">
            Sign in
          </Link>
        </nav>
      )}
    </>
  );
}
