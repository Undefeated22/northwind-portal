"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { cancelOrder } from "@/lib/trading/actions";

export type WorkingOrderView = {
  id: string;
  symbol: string;
  side: "BUY" | "SELL";
  type: string;
  lotsText: string;
  levelText: string;
  accountNumber: string;
};

/**
 * Orders resting with the engine, each cancellable. The server action re-checks
 * ownership and that the order is still WORKING — the list is a view, the
 * database decides.
 */
export function WorkingOrders({ orders }: { orders: WorkingOrderView[] }) {
  const [pending, start] = React.useTransition();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  if (!orders.length) {
    return <p className="p-3 text-[12.5px] text-ink-3">No working orders. Limit and stop orders wait here until the market reaches their level.</p>;
  }

  return (
    <div className="flex flex-col">
      <ul className="divide-y divide-line">
        {orders.map((o) => (
          <li key={o.id} className="flex items-center gap-2 px-3 py-2 text-[12.5px]">
            <span className="flex-1 min-w-0">
              <span className="font-semibold text-ink">{o.symbol}</span>{" "}
              <span className={o.side === "BUY" ? "text-pos" : "text-neg"}>{o.side === "BUY" ? "Buy" : "Sell"}</span>{" "}
              <span className="text-ink-3">{o.type.toLowerCase()} · {o.lotsText} lots @ {o.levelText} · #{o.accountNumber}</span>
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending && busy === o.id}
              onClick={() => {
                setBusy(o.id);
                setMessage(null);
                start(async () => {
                  const r = await cancelOrder(o.id);
                  setMessage(r.ok ? r.message : r.error);
                  setBusy(null);
                });
              }}
            >
              {pending && busy === o.id ? "Cancelling…" : "Cancel"}
            </Button>
          </li>
        ))}
      </ul>
      {message && <p className="px-3 py-2 text-[12px] text-ink-2 border-t border-line" role="status">{message}</p>}
    </div>
  );
}
