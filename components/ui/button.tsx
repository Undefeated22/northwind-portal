import * as React from "react";
import NextLink from "next/link";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

const button = cva(
  "inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap " +
    "transition-[background-color,border-color,color,box-shadow,filter] duration-[120ms] ease-[var(--ease-helix)] " +
    "disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:brightness-110 active:brightness-95 shadow-e1",
        secondary: "bg-surface text-ink border border-line-2 hover:bg-sunken hover:border-ink-3",
        ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
        danger: "bg-neg text-white hover:brightness-110 active:brightness-95",
        quiet: "text-ink-3 hover:text-ink hover:bg-sunken",
        link: "text-accent underline-offset-4 hover:underline p-0 h-auto",
      },
      size: {
        sm: "h-8 px-2.5 text-[12.5px] [&_svg]:size-3.5",
        md: "h-[var(--control-h)] px-3.5 text-[13.5px] [&_svg]:size-4",
        lg: "h-11 px-5 text-[14.5px] [&_svg]:size-[18px]",
        icon: "h-[var(--control-h)] w-[var(--control-h)] [&_svg]:size-4",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(button({ variant, size }), className)} {...props} />;
}

export { button as buttonVariants };

/** Same visual contract as Button, rendered as a link. Never nest one inside the other. */
export function LinkButton({
  className, variant, size, href, prefetch, children, ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> &
  VariantProps<typeof button> & { href: string; prefetch?: boolean }) {
  return (
    <NextLink href={href} prefetch={prefetch} className={cn(button({ variant, size }), className)} {...props}>
      {children}
    </NextLink>
  );
}
