import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

export function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto max-w-[1200px] px-5", className)}>{children}</div>;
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
      <Container className="py-16 sm:py-20 flex flex-col gap-5">
        {eyebrow && <p className="label !text-accent">{eyebrow}</p>}
        <h1 className="text-[clamp(30px,5vw,50px)] leading-[1.05] font-semibold tracking-[-0.03em] text-ink max-w-[20ch]">
          {title}
        </h1>
        {lede && <p className="text-[17px] text-ink-2 leading-relaxed max-w-[62ch]">{lede}</p>}
        {actions && <div className="flex flex-wrap items-center gap-3 pt-2">{actions}</div>}
        {children}
      </Container>
    </section>
  );
}

export function Section({
  title, lede, children, className, id,
}: {
  title?: string;
  lede?: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("py-14 sm:py-16", className)}>
      <Container className="flex flex-col gap-8">
        {(title || lede) && (
          <div className="flex flex-col gap-3 max-w-[62ch]">
            {title && <h2 className="text-[clamp(22px,3vw,30px)] font-semibold tracking-[-0.02em] text-ink">{title}</h2>}
            {lede && <p className="text-[15px] text-ink-2 leading-relaxed">{lede}</p>}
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
        "inline-flex items-center gap-2 h-11 px-5 rounded-[6px] text-[14.5px] font-medium transition-[filter,background-color,border-color]",
        variant === "primary" && "bg-accent text-accent-fg hover:brightness-110 shadow-e1",
        variant === "secondary" && "border border-line-2 text-ink hover:bg-sunken",
        variant === "quiet" && "text-accent hover:underline underline-offset-4 px-0 h-auto",
      )}
    >
      {children}
      {variant === "quiet" && <ArrowRight className="size-4" aria-hidden />}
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
    <article className={cn("flex flex-col gap-2.5 rounded-[10px] border border-line bg-surface p-5 shadow-e1", className)}>
      <h3 className="text-[15.5px] font-semibold text-ink">{title}</h3>
      <div className="text-[13.5px] text-ink-2 leading-relaxed">{body}</div>
      {footer && <div className="mt-auto pt-2">{footer}</div>}
    </article>
  );
}
