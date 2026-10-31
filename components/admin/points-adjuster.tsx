"use client";

import * as React from "react";
import { Coins } from "lucide-react";
import { adjustPoints, type ActionResult } from "@/lib/admin/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function PointsAdjuster({ userId }: { userId: string }) {
  const [delta, setDelta] = React.useState("");
  const [note, setNote] = React.useState("");
  const [result, setResult] = React.useState<ActionResult | null>(null);
  const [pending, startTransition] = React.useTransition();

  return (
    <div className="rounded-card border border-line bg-surface shadow-e1 p-4 flex flex-col gap-2.5">
      <div className="flex gap-2">
        <input
          type="number" value={delta} onChange={(e) => setDelta(e.target.value)}
          placeholder="e.g. 500 or -250" aria-label="Points adjustment"
          className="h-[var(--control-h)] px-3 rounded-control border border-line-2 bg-surface text-[13px] font-[family-name:var(--font-mono)] text-ink outline-none focus:border-accent w-[160px]"
        />
        <input
          type="text" value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Reason — the client sees this" aria-label="Reason"
          className="flex-1 h-[var(--control-h)] px-3 rounded-control border border-line-2 bg-surface text-[13px] text-ink outline-none placeholder:text-ink-4 focus:border-accent"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          variant="primary" size="md"
          disabled={pending || !delta || note.trim().length < 3}
          onClick={() => startTransition(async () => setResult(await adjustPoints({ userId, delta, note: note.trim() })))}
        >
          <Coins aria-hidden /> Apply adjustment
        </Button>
        {result && (
          <span className={cn("text-[12.5px]", result.ok ? "text-pos" : "text-neg")}>
            {result.ok ? (result.message ?? "Done") : result.error}
          </span>
        )}
      </div>
      <p className="text-[11.5px] text-ink-3">
        A debit that would take the balance below zero is refused. Every adjustment is a ledger row and is audited.
      </p>
    </div>
  );
}
