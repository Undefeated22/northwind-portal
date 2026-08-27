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
