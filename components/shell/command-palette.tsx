"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Search, CornerDownLeft, Moon, Sun, Rows3, Rows2 } from "lucide-react";
import { useTheme } from "next-themes";
import { NAV, UTILITY } from "@/lib/nav";
import { useDensity } from "./density";

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { density, setDensity } = useDensity();

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command palette"
      shouldFilter
      className="fixed inset-0 z-[100]"
    >
      <div
        className="absolute inset-0 bg-ink/25 dark:bg-black/60 backdrop-blur-[2px]"
        onClick={() => onOpenChange(false)}
        aria-hidden
      />
      <div
        className="relative mx-auto mt-[12vh] w-[min(92vw,600px)] rounded-overlay border border-line
                   bg-raised shadow-e3 overflow-hidden"
      >
        <div className="flex items-center gap-2.5 px-3.5 h-12 border-b border-line">
          <Search className="size-4 text-ink-4 shrink-0" aria-hidden />
          <Command.Input
            autoFocus
            placeholder="Search pages, markets, reports…"
            className="flex-1 bg-transparent outline-none text-[14px] text-ink placeholder:text-ink-4"
          />
          <kbd className="hidden sm:block text-[10.5px] font-[family-name:var(--font-mono)] text-ink-4 border border-line rounded px-1.5 py-0.5">
            ESC
          </kbd>
        </div>

        <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto p-2">
          <Command.Empty className="px-3 py-8 text-center text-[13px] text-ink-3">
            No matches. Try a page name, a report, or an instrument.
          </Command.Empty>

          {NAV.map((group) => (
            <Command.Group
              key={group.id}
              heading={group.label}
              className="[&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
            >
              {group.items.map((item) => (
                <Item key={item.href} value={`${group.label} ${item.label} ${item.keywords?.join(" ") ?? ""}`} onSelect={() => go(item.href)}>
                  <item.icon className="size-4 text-ink-3" aria-hidden />
                  <span>{item.label}</span>
                  <span className="ml-auto text-[11px] font-[family-name:var(--font-mono)] text-ink-4">{item.href}</span>
                </Item>
              ))}
            </Command.Group>
          ))}

          <Command.Group heading="Account" className="[&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
            {UTILITY.map((item) => (
              <Item key={item.href} value={`${item.label} ${item.keywords?.join(" ") ?? ""}`} onSelect={() => go(item.href)}>
                <item.icon className="size-4 text-ink-3" aria-hidden />
                <span>{item.label}</span>
              </Item>
            ))}
          </Command.Group>

          <Command.Group heading="Preferences" className="[&_[cmdk-group-heading]]:label [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
            <Item
              value="toggle theme dark light appearance"
              onSelect={() => { setTheme(theme === "dark" ? "light" : "dark"); onOpenChange(false); }}
            >
              {theme === "dark" ? <Sun className="size-4 text-ink-3" aria-hidden /> : <Moon className="size-4 text-ink-3" aria-hidden />}
              <span>Switch to {theme === "dark" ? "light" : "dark"} theme</span>
            </Item>
            <Item
              value="density compact comfortable row height"
              onSelect={() => { setDensity(density === "compact" ? "comfortable" : "compact"); onOpenChange(false); }}
            >
              {density === "compact" ? <Rows3 className="size-4 text-ink-3" aria-hidden /> : <Rows2 className="size-4 text-ink-3" aria-hidden />}
              <span>Use {density === "compact" ? "comfortable" : "compact"} density</span>
            </Item>
          </Command.Group>
        </Command.List>

        <div className="flex items-center gap-3 px-3.5 h-9 border-t border-line bg-sunken text-[11px] text-ink-4">
          <span className="flex items-center gap-1">
            <CornerDownLeft className="size-3" aria-hidden /> to select
          </span>
          <span className="flex items-center gap-1">↑↓ to navigate</span>
        </div>
      </div>
    </Command.Dialog>
  );
}

function Item({ children, value, onSelect }: { children: React.ReactNode; value: string; onSelect: () => void }) {
  return (
    <Command.Item
      value={value}
      onSelect={onSelect}
      className="flex items-center gap-2.5 px-2 h-9 rounded-control text-[13.5px] text-ink-2 cursor-pointer
                 data-[selected=true]:bg-accent-soft data-[selected=true]:text-ink"
    >
      {children}
    </Command.Item>
  );
}
