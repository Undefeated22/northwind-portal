import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ADMIN_NAV } from "@/lib/admin/nav";
import { BrandMark } from "@/components/shell/brand-mark";
import { Badge } from "@/components/ui/badge";
import { AdminNavLink } from "./admin-nav-link";
import type { StaffUser } from "@/lib/admin/dal";

/**
 * A visually distinct shell.
 *
 * Back-office and client portal look deliberately different — a staff member
 * should never be unsure which one they are acting in, because the same button
 * means very different things in each.
 */
export function AdminShell({ staff, children }: { staff: StaffUser; children: React.ReactNode }) {
  const visible = ADMIN_NAV.filter((i) => staff.permissions.has(i.permission));

  return (
    <div className="min-h-dvh flex flex-col bg-canvas">
      <header className="h-14 shrink-0 flex items-center gap-3 px-4 bg-ink text-canvas">
        <BrandMark className="size-[22px] text-canvas" />
        <span className="text-[14px] font-semibold font-[family-name:var(--font-display)]">Back office</span>
        <Badge tone="warning" className="!bg-warn/20 !text-warn">Staff</Badge>

        <div className="ml-auto flex items-center gap-4">
          <Link href="/app" className="flex items-center gap-1.5 text-[12.5px] text-canvas/70 hover:text-canvas">
            <ArrowLeft className="size-3.5" aria-hidden /> Client portal
          </Link>
          <div className="text-right">
            <p className="text-[12.5px] font-medium leading-tight">{staff.name}</p>
            <p className="text-[10.5px] text-canvas/60 font-[family-name:var(--font-mono)]">
              {staff.employeeRef ?? "—"} · {staff.roles.filter((r) => r !== "CLIENT").join(", ")}
            </p>
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0">
        <nav aria-label="Back office" className="hidden md:flex w-[212px] shrink-0 flex-col gap-0.5 p-2.5 border-r border-line bg-surface">
          {visible.map((item) => <AdminNavLink key={item.href} item={item} />)}
          <p className="mt-auto px-2.5 py-2 text-[11px] text-ink-4 leading-snug">
            {staff.permissions.size} of 17 permissions.
            Every change here is audited.
          </p>
        </nav>

        <main className="flex-1 min-w-0 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1400px] px-4 sm:px-6 py-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
