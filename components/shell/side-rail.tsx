"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { NAV, UTILITY, isActive, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/cn";

function RailLink({
  item, collapsed, badge,
}: {
  item: NavItem;
  collapsed: boolean;
  badge?: number;
}) {
  const pathname = usePathname();
  const active = isActive(pathname, item);
  const Icon = item.icon;
  const activeRef = React.useRef<HTMLAnchorElement>(null);

  // With every group open the rail can exceed the viewport, so the current
  // route is scrolled into view rather than left below the fold.
  React.useEffect(() => {
    if (active) activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <Link
      href={item.href}
      ref={active ? activeRef : undefined}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group/link relative flex items-center gap-2.5 rounded-control text-[13.5px] outline-none",
        "transition-colors duration-[120ms] ease-[var(--ease-helix)]",
        collapsed ? "justify-center h-9 w-9 mx-auto" : "h-8 px-2.5",
        active
          ? "bg-accent-soft text-accent font-medium"
          : "text-ink-2 hover:bg-sunken hover:text-ink",
      )}
    >
      {/* the active marker is a solid bar plus weight, not colour alone */}
      {active && !collapsed && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-[2.5px] rounded-r-full bg-accent" aria-hidden />
      )}
      <Icon className={cn("size-4 shrink-0", active ? "text-accent" : "text-ink-3 group-hover/link:text-ink-2")} strokeWidth={1.9} aria-hidden />
      {!collapsed && <span className="truncate">{item.label}</span>}
      {!collapsed && badge ? (
        <span className={cn(
          "ml-auto min-w-4 h-4 px-1 grid place-items-center rounded-full text-[10px] font-semibold font-[family-name:var(--font-mono)]",
          "bg-accent text-accent-fg",
        )}>
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
      {collapsed && badge ? (
        <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent" aria-hidden />
      ) : null}

      {collapsed && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-full ml-2 z-50 whitespace-nowrap rounded-control border border-line
                     bg-raised px-2 py-1 text-[12px] text-ink shadow-e2 opacity-0 translate-x-[-4px]
                     transition-[opacity,transform] duration-[120ms] group-hover/link:opacity-100
                     group-hover/link:translate-x-0 group-focus-visible/link:opacity-100"
        >
          {item.label}
        </span>
      )}
    </Link>
  );
}

export function SideRail({
  collapsed, onToggle, badges = {},
}: {
  collapsed: boolean;
  onToggle: () => void;
  badges?: Record<string, number>;
}) {
  const pathname = usePathname();

  // groups start open — a rail of nothing but category words tells you nothing.
  // Collapsed state is per group and remembered for the session.
  const [open, setOpen] = React.useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV.map((g) => [g.id, true])),
  );

  // No effect that force-opens the active group on navigation: if someone
  // collapsed a group, re-opening it under them ignores what they asked for.
  // Groups start open, and the active item is scrolled into view either way.

  return (
    <nav
      aria-label="Main"
      className={cn(
        "h-full flex flex-col bg-surface border-r border-line",
        "transition-[width] duration-200 ease-[var(--ease-helix)]",
        collapsed ? "w-[60px]" : "w-[248px]",
      )}
    >
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 flex flex-col gap-0.5">
        {NAV.map((group) => {
          // one-item groups render flat — a disclosure for a single link is noise
          if (group.items.length === 1) {
            return <RailLink key={group.id} item={group.items[0]} collapsed={collapsed} badge={badges[group.items[0].href]} />;
          }

          const groupActive = group.items.some((i) => isActive(pathname, i));
          const isOpen = collapsed ? true : (open[group.id] ?? false);

          return (
            <div key={group.id} className={cn(!collapsed && "mt-1.5 first:mt-0")}>
              {collapsed ? (
                <div className="my-1.5 mx-auto h-px w-5 bg-line" aria-hidden />
              ) : (
                <button
                  type="button"
                  onClick={() => setOpen((p) => ({ ...p, [group.id]: !p[group.id] }))}
                  aria-expanded={isOpen}
                  className={cn(
                    "w-full flex items-center gap-2 h-7 px-2.5 rounded-control text-left outline-none",
                    "label !text-[10px] transition-colors duration-[120ms]",
                    groupActive ? "!text-ink-2" : "hover:!text-ink-2",
                  )}
                >
                  <span className="truncate">{group.label}</span>
                  <ChevronDown
                    className={cn("ml-auto size-3.5 text-ink-4 transition-transform duration-200 ease-[var(--ease-helix)]", isOpen && "rotate-180")}
                    aria-hidden
                  />
                </button>
              )}

              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-200 ease-[var(--ease-helix)]",
                  isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="overflow-hidden">
                  <div className="flex flex-col gap-0.5 pt-0.5">
                    {group.items.map((item) => (
                      <RailLink key={item.href} item={item} collapsed={collapsed} badge={badges[item.href]} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-2.5 py-2 border-t border-line flex flex-col gap-0.5">
        {UTILITY.map((item) => (
          <RailLink key={item.href} item={item} collapsed={collapsed} badge={badges[item.href]} />
        ))}
      </div>

      <div className="px-2.5 pb-3 pt-1">
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "flex items-center gap-2.5 rounded-control text-[12.5px] text-ink-3 outline-none",
            "hover:bg-sunken hover:text-ink transition-colors duration-[120ms]",
            collapsed ? "justify-center h-9 w-9 mx-auto" : "h-8 px-2.5 w-full",
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </nav>
  );
}
