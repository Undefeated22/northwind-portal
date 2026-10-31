import { cn } from "@/lib/cn";

/** Original geometric mark — an ascending pair of strokes. No reference asset involved. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-6", className)} role="img" aria-label="Northwind Markets">
      <path d="M3 17.5 L9 11 L13 15 L21 5.5" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 21.5 L9 15 L13 19 L21 9.5" fill="none" stroke="currentColor" strokeWidth="2.4"
            strokeLinecap="round" strokeLinejoin="round" opacity=".32" />
    </svg>
  );
}

/**
 * The mark on its brand tile — the lockup used everywhere the logo appears.
 * The tile is the theme-fixed brand fill, so the white mark keeps its contrast
 * in dark mode too.
 */
export function BrandTile({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-control bg-brand text-white",
        size === "sm" && "size-7 [&_svg]:size-4",
        size === "md" && "size-8 [&_svg]:size-[18px]",
        size === "lg" && "size-10 [&_svg]:size-6",
        className,
      )}
    >
      <BrandMark />
    </span>
  );
}
