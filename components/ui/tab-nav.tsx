"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/**
 * One tab idiom for the whole product. The reference used pills, underline tabs
 * and segmented controls interchangeably, sometimes stacked three deep.
 */
export function TabNav({ items, className }: { items: { label: string; href: string }[]; className?: string }) {
  const pathname = usePathname();

  return (
    <nav className={cn("relative flex items-center gap-0.5 border-b border-line -mb-px overflow-x-auto", className)}>
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative px-3 h-9 flex items-center text-[13.5px] whitespace-nowrap rounded-t-control",
              "transition-colors duration-[120ms]",
              active ? "text-ink font-medium" : "text-ink-3 hover:text-ink-2 hover:bg-sunken",
            )}
          >
            {item.label}
            {active && <span className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-accent" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}
