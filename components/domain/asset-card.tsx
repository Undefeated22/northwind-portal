import { cn } from "@/lib/cn";
import { formatRail, type Asset } from "@/lib/demo/funding";

const GLYPH: Record<string, { text: string; className: string }> = {
  USDT: { text: "₮", className: "bg-[#00A478]/12 text-[#00805E] dark:text-[#2FCF9B]" },
  USDC: { text: "$", className: "bg-[#2775CA]/12 text-[#1F5DA0] dark:text-[#6C97FF]" },
  BTC:  { text: "₿", className: "bg-[#F7931A]/14 text-[#A96A00] dark:text-[#E5A845]" },
  ETH:  { text: "Ξ", className: "bg-[#627EEA]/14 text-[#4257B2] dark:text-[#8FA3F0]" },
};

/**
 * Deposit and withdrawal show the SAME attributes, so the two sides can actually
 * be compared. The reference showed limits on one and fee on the other.
 */
export function AssetCard({
  asset, mode, selected, onSelect,
}: {
  asset: Asset;
  mode: "deposit" | "withdraw";
  selected?: boolean;
  onSelect: () => void;
}) {
  const fastest = asset.networks.reduce((a, b) => (a.feeFlatMinor <= b.feeFlatMinor ? a : b));
  const min = mode === "deposit" ? fastest.minDepositMinor : fastest.minWithdrawalMinor;
  const glyph = GLYPH[asset.id];

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "group text-left rounded-[10px] border bg-surface p-4 flex flex-col gap-3 shadow-e1",
        "transition-[border-color,box-shadow] duration-[120ms] outline-none",
        selected ? "border-accent ring-2 ring-accent/25" : "border-line hover:border-line-2",
      )}
    >
      <div className="flex items-center gap-3">
        <span className={cn("grid place-items-center size-9 rounded-[9px] text-[17px] font-semibold shrink-0", glyph.className)} aria-hidden>
          {glyph.text}
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold text-ink">{asset.id}</span>
          <span className="block text-[12px] text-ink-3 truncate">{asset.name}</span>
        </span>
      </div>

      <dl className="flex flex-col gap-1 text-[12px]">
        <div className="flex justify-between gap-3">
          <dt className="text-ink-3">Networks</dt>
          <dd className="text-ink-2 text-right">{asset.networks.length}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-ink-3">Fastest</dt>
          <dd className="text-ink-2 text-right">{fastest.arrival}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-ink-3">Network fee from</dt>
          <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2 text-right">
            {formatRail(fastest.feeFlatMinor, asset)} {asset.id}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-ink-3">Minimum</dt>
          <dd className="font-[family-name:var(--font-mono)] tabular-nums text-ink-2 text-right">
            {formatRail(min, asset)} {asset.id}
          </dd>
        </div>
      </dl>
    </button>
  );
}
