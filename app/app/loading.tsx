import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown inside the shell while a portal page's data loads. Shaped like the page
 * it stands in for — title, a row of figure tiles, a panel — so nothing jumps
 * when the real content arrives. Never a spinner.
 */
export default function PortalLoading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading</span>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64 rounded-full" />
        <Skeleton className="h-4 w-80 max-w-full rounded-full" />
      </div>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <Skeleton className="h-3 w-20 rounded-full" />
            <Skeleton className="h-7 w-28 rounded-full" />
            <Skeleton className="h-3 w-16 rounded-full" />
          </div>
        ))}
      </div>
      <div className="rounded-card border border-line bg-surface p-4 flex flex-col gap-3">
        <Skeleton className="h-4 w-40 rounded-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}
