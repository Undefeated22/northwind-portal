import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/cn";

export type TickerItem = { symbol: string; price: string; changePct: number };

/**
 * A scrolling strip of prices. Direction is
 * a glyph plus an explicit sign, never colour alone. The list is rendered
 * twice for a seamless loop; the copy is hidden from assistive tech.
 */
export function Ticker({ items }: { items: TickerItem[] }) {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={hidden || undefined}>
      {items.map((i) => {
        const Icon = i.changePct > 0 ? ArrowUpRight : i.changePct < 0 ? ArrowDownRight : Minus;
        return (
          <li key={i.symbol} className="flex items-center gap-2.5 whitespace-nowrap">
            <span className="font-bold text-ink text-[14px] tracking-[-0.01em]">{i.symbol}</span>
            <span className="font-[family-name:var(--font-mono)] tabular-nums text-[13px] text-ink-2">{i.price}</span>
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-[family-name:var(--font-mono)] tabular-nums text-[12.5px] font-medium",
                i.changePct > 0 ? "text-pos" : i.changePct < 0 ? "text-neg" : "text-ink-3",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {i.changePct > 0 ? "+" : ""}{i.changePct.toFixed(2)}%
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="relative flex items-center border-y border-line bg-surface">
      <span className="sr-only">Illustrative prices</span>
      <div className="relative flex-1 overflow-hidden py-3.5 [mask-image:linear-gradient(90deg,transparent,#000_6%,#000_94%,transparent)]">
        <div className="marquee flex w-max">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </div>
  );
}
