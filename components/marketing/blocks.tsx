import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto max-w-[1240px] px-5 sm:px-8", className)}>{children}</div>;
}

/** Page hero. Marketing gets air and a larger type scale than the portal does. */
export function Hero({
  eyebrow, title, lede, actions, children,
}: {
  eyebrow?: string;
  title: string;
  lede?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="border-b border-line bg-surface">
      <Container className="py-14 sm:py-20 flex flex-col gap-5">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1 className="display text-[clamp(32px,5vw,52px)] text-ink max-w-[20ch]">{title}</h1>
        {lede && <p className="text-[17px] text-ink-2 leading-relaxed max-w-[62ch]">{lede}</p>}
        {actions && <div className="flex flex-wrap items-center gap-3 pt-2">{actions}</div>}
        {children}
      </Container>
    </section>
  );
}

/** Section label: a small rule and an uppercase word. Quiet by design. */
export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-2.5 label !text-accent">
      <span className="h-px w-6 bg-accent" aria-hidden />
      {children}
    </p>
  );
}

export function Section({
  title, lede, children, className, id, eyebrow,
}: {
  title?: string;
  lede?: string;
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("py-14 sm:py-20", className)}>
      <Container className="flex flex-col gap-10">
        {(title || lede) && (
          <div className="reveal flex flex-col gap-3 max-w-[62ch]">
            {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
            {title && <h2 className="display text-[clamp(24px,3.2vw,36px)] text-ink">{title}</h2>}
            {lede && <p className="text-[16px] text-ink-2 leading-relaxed">{lede}</p>}
          </div>
        )}
        {children}
      </Container>
    </section>
  );
}

export function CtaLink({
  href, children, variant = "primary",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "quiet";
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2 font-medium transition-[filter,background-color,border-color]",
        variant !== "quiet" && "h-11 px-5 rounded-control text-[14.5px]",
        variant === "primary" && "bg-accent text-accent-fg hover:brightness-110 shadow-e1",
        variant === "secondary" && "border border-line-2 bg-surface text-ink hover:bg-sunken",
        variant === "quiet" && "text-accent text-[14.5px] hover:underline underline-offset-4",
      )}
    >
      {children}
      {variant !== "secondary" && (
        <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />
      )}
    </Link>
  );
}

export function Card({
  title, body, footer, className,
}: {
  title: React.ReactNode;
  body: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  return (
    <article className={cn("reveal flex flex-col gap-2.5 rounded-card border border-line bg-surface p-5 shadow-e1", className)}>
      <h3 className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      <div className="text-[14px] text-ink-2 leading-relaxed">{body}</div>
      {footer && <div className="mt-auto pt-2">{footer}</div>}
    </article>
  );
}
