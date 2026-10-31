"use client";

import * as React from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { LifeBuoy, X, MessageSquare, BookOpen, Ticket, Mail } from "lucide-react";
import { BRAND } from "@/config/brand";

const OPTIONS = [
  { icon: MessageSquare, title: "Live chat", body: "Typically replies in a few minutes", href: "/app/support" },
  { icon: Ticket, title: "Submit a ticket", body: "Track a request end to end", href: "/app/support" },
  { icon: BookOpen, title: "Help centre", body: "Guides for funding, verification and platforms", href: "/app/support" },
  { icon: Mail, title: "Email us", body: BRAND.supportEmail, href: "/app/support" },
];

/**
 * Sits above the mobile tab bar and stays out of the content column, so it
 * cannot cover a card action the way the reference widget did.
 */
export function SupportLauncher() {
  const [open, setOpen] = React.useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className="fixed right-4 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.75rem)] lg:bottom-4 z-30
                   flex items-center gap-2 h-10 pl-3 pr-3.5 rounded-full bg-ink text-canvas shadow-e3
                   hover:brightness-125 transition-[filter] duration-[120ms]"
        aria-label="Get help"
      >
        <LifeBuoy className="size-4" aria-hidden />
        <span className="text-[13px] font-medium hidden sm:block">Help</span>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/25 dark:bg-black/60 backdrop-blur-[2px]" />
        <Dialog.Content
          className="fixed z-50 right-0 bottom-0 top-0 w-[min(92vw,380px)] bg-surface border-l border-line
                     shadow-e3 flex flex-col outline-none"
        >
          <div className="h-14 shrink-0 flex items-center justify-between px-4 border-b border-line">
            <Dialog.Title className="text-[15px] font-semibold text-ink">How can we help?</Dialog.Title>
            <Dialog.Close className="grid place-items-center size-8 rounded-control text-ink-3 hover:bg-sunken" aria-label="Close">
              <X className="size-4" aria-hidden />
            </Dialog.Close>
          </div>
          <Dialog.Description className="px-4 pt-4 text-[13px] text-ink-3">
            Pick the channel that suits you. Ticket history and past conversations live in Support.
          </Dialog.Description>
          <div className="p-3 flex flex-col gap-1.5">
            {OPTIONS.map((o) => (
              <Link
                key={o.title}
                href={o.href}
                onClick={() => setOpen(false)}
                className="flex items-start gap-3 p-3 rounded-card border border-line bg-surface
                           hover:border-line-2 hover:bg-sunken transition-colors"
              >
                <span className="grid place-items-center size-8 rounded-control bg-accent-soft text-accent shrink-0">
                  <o.icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-medium text-ink">{o.title}</span>
                  <span className="block text-[12.5px] text-ink-3 truncate">{o.body}</span>
                </span>
              </Link>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
