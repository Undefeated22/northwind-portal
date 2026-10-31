/**
 * The brand half of the sign-in and register screens.
 *
 * Drawn in the terminal palette — dark in both themes, like the platform it
 * introduces. Hidden below `lg`, where the form gets the whole screen.
 */
export function AuthPanel({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <aside className="relative hidden lg:flex flex-col justify-center overflow-hidden border-l border-term-line bg-term-bg px-14 py-16 text-term-ink">
      <div className="relative flex max-w-[460px] flex-col gap-6">
        <h2 className="display text-[clamp(28px,2.6vw,38px)]">{title}</h2>
        {children}
      </div>
    </aside>
  );
}

/** A frosted row on the brand panel. */
export function AuthPanelItem({ title, body, mono }: { title: string; body: string; mono?: boolean }) {
  return (
    <div className="rounded-control border border-term-line bg-term-panel px-4 py-3">
      <p className={mono ? "text-[13px] font-medium font-[family-name:var(--font-mono)]" : "text-[14px] font-semibold"}>
        {title}
      </p>
      <p className="mt-0.5 text-[13px] text-term-ink-2">{body}</p>
    </div>
  );
}
