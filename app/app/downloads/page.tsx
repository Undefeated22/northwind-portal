import type { Metadata } from "next";
import { Download as DownloadIcon, Monitor, Smartphone, HardDrive, Info } from "lucide-react";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth/dal";
import { PageHeader } from "@/components/ui/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Downloads" };

const ICON: Record<string, typeof Monitor> = {
  WEB: Smartphone, DESKTOP: Monitor, MT4: HardDrive, MT5: HardDrive,
};

const REQUIREMENTS: Record<string, string> = {
  WEB: "iOS 16 or later · Android 10 or later",
  DESKTOP: "Windows 11 · macOS 13 or later · 8 GB RAM",
  MT4: "Windows 10 or later · Wine 8 on Linux",
  MT5: "Windows 10 or later · macOS 13 via the official wrapper",
};

const mb = (bytes: bigint) => `${(Number(bytes) / 1_000_000).toFixed(0)} MB`;

export default async function DownloadsPage() {
  await requireSession();
  const downloads = await db.download.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true, slug: true, name: true, platformKind: true,
      releases: {
        orderBy: { releasedAt: "desc" },
        select: { id: true, version: true, releaseNotes: true, sizeBytes: true, checksum: true, releasedAt: true, isCurrent: true },
      },
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Downloads"
        description="Every platform, with its version, size, release date and what changed."
      />

      {downloads.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {downloads.map((d) => {
            const current = d.releases.find((r) => r.isCurrent) ?? d.releases[0];
            const previous = d.releases.filter((r) => r.id !== current?.id);
            const Icon = ICON[d.platformKind] ?? HardDrive;

            return (
              <article key={d.id} className="flex flex-col rounded-[10px] border border-line bg-surface shadow-e1 overflow-hidden">
                <div className="flex items-start gap-3 px-4 py-3.5 border-b border-line">
                  <span className="grid place-items-center size-10 rounded-[10px] bg-accent-soft text-accent shrink-0">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[15px] font-semibold text-ink">{d.name}</h2>
                    <p className="text-[11.5px] text-ink-3 font-[family-name:var(--font-mono)]">
                      {current ? `v${current.version} · ${mb(current.sizeBytes)} · ${formatDate(current.releasedAt)}` : "no release"}
                    </p>
                  </div>
                  <Badge tone="neutral">{d.platformKind}</Badge>
                </div>

                <div className="p-4 flex flex-col gap-3 flex-1">
                  {/* The reference's download pages answered none of these. */}
                  {current?.releaseNotes && (
                    <div>
                      <p className="label mb-1">What&apos;s new</p>
                      <p className="text-[13px] text-ink-2 leading-relaxed">{current.releaseNotes}</p>
                    </div>
                  )}

                  <div>
                    <p className="label mb-1">Requirements</p>
                    <p className="text-[12.5px] text-ink-3">{REQUIREMENTS[d.platformKind] ?? "See documentation"}</p>
                  </div>

                  {current && (
                    <div>
                      <p className="label mb-1">Checksum</p>
                      <code className="block text-[11px] font-[family-name:var(--font-mono)] text-ink-3 break-all">
                        {current.checksum}
                      </code>
                    </div>
                  )}

                  {previous.length > 0 && (
                    <details className="rounded-[8px] border border-line bg-sunken/50 px-3 py-2">
                      <summary className="text-[12.5px] text-ink-2 cursor-pointer select-none">
                        Previous releases ({previous.length})
                      </summary>
                      <ul className="mt-2 flex flex-col gap-1.5">
                        {previous.map((r) => (
                          <li key={r.id} className="flex items-center justify-between text-[12px]">
                            <span className="font-[family-name:var(--font-mono)] text-ink-2">v{r.version}</span>
                            <span className="text-ink-3">{formatDate(r.releasedAt)} · {mb(r.sizeBytes)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}

                  <div className="mt-auto pt-1">
                    <Button variant="primary" size="md" disabled>
                      <DownloadIcon aria-hidden /> Download v{current?.version ?? "—"}
                    </Button>
                    <p className="text-[11.5px] text-ink-3 mt-1.5">
                      Downloads are disabled in this prototype — no installer is hosted.
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[10px] border border-line bg-surface shadow-e1">
          <EmptyState icon={DownloadIcon} title="No downloads available" description="Platform builds will be listed here." />
        </div>
      )}

      <div className="flex gap-3 rounded-[10px] border border-line bg-surface px-4 py-3 shadow-e1">
        <Info className="size-4 text-accent shrink-0 mt-0.5" aria-hidden />
        <p className="text-[12.5px] text-ink-2 leading-relaxed">
          Trading leveraged products carries significant risk and may not be suitable for everyone. Losses can
          exceed deposits. This is a prototype and is not a regulated service.
        </p>
      </div>
    </div>
  );
}
