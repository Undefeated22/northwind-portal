import type { ColumnDef } from "@/lib/table/types";
import { money } from "@/lib/format";

/**
 * The four reports, as configuration.
 *
 * Each one is a column list and a query. There is no per-report table component,
 * no per-report cell renderer and no per-report CSV writer — which is why the
 * reference's four reports behaved four different ways.
 */

const usd = (minor: bigint, scale = 2) => money(minor, "USD", scale);

// ── shared option sets ────────────────────────────────────────────────────
const MOVEMENT_STATUS = [
  { value: "DRAFT", label: "Draft", tone: "neutral" as const },
  { value: "PENDING", label: "Pending", tone: "warning" as const },
  { value: "IN_REVIEW", label: "In review", tone: "warning" as const },
  { value: "PROCESSING", label: "Processing", tone: "accent" as const },
  { value: "BROADCAST", label: "Broadcast", tone: "accent" as const },
  { value: "AWAITING_CONFIRMATION", label: "Awaiting confirmation", tone: "accent" as const },
  { value: "COMPLETED", label: "Completed", tone: "positive" as const },
  { value: "REVERSED", label: "Reversed", tone: "negative" as const },
  { value: "REJECTED", label: "Rejected", tone: "negative" as const },
  { value: "FAILED", label: "Failed", tone: "negative" as const },
  { value: "CANCELLED", label: "Cancelled", tone: "neutral" as const },
];

// ── transactions ──────────────────────────────────────────────────────────
export type TransactionRow = {
  id: string;
  reference: string;
  kind: string;
  status: string;
  createdAt: Date;
  amountMinor: bigint;
  /** False while a movement has no ledger legs: the amount is expected, not moved. */
  settled: boolean;
  accountNumber: string | null;
  /** Asset and network, for movements that came in over a rail. */
  rail: string | null;
};

export const transactionColumns: ColumnDef<TransactionRow>[] = [
  { key: "reference", header: "Reference", type: { kind: "id" }, get: (r) => r.reference,
    sortable: true, sticky: true, mobileRole: "title" },
  { key: "kind", header: "Type", type: { kind: "enum", options: [
      { value: "DEPOSIT", label: "Deposit", tone: "positive" },
      { value: "WITHDRAWAL", label: "Withdrawal", tone: "warning" },
      { value: "INTERNAL_TRANSFER", label: "Transfer", tone: "accent" },
      { value: "CREDIT", label: "Credit", tone: "neutral" },
      { value: "FEE", label: "Fee", tone: "neutral" },
      { value: "ADJUSTMENT", label: "Adjustment", tone: "neutral" },
    ] }, get: (r) => r.kind, sortable: true, filterable: true, mobileRole: "subtitle" },
  { key: "status", header: "Status", type: { kind: "enum", options: MOVEMENT_STATUS },
    get: (r) => r.status, sortable: true, filterable: true, mobileRole: "meta" },
  // Not sortable: the amount is the sum of a transaction's ledger legs, so no
  // column exists to order by. It was declared sortable and silently fell
  // through to the createdAt fallback — the header offered a sort it could not
  // perform and rows came back in date order.
  { key: "amount", header: "Amount", type: { kind: "signedMoney" },
    get: (r) => usd(r.amountMinor), sortable: false, mobileRole: "value" },
  { key: "account", header: "Account", type: { kind: "id" }, get: (r) => r.accountNumber, mobileRole: "meta" },
  { key: "rail", header: "Network", type: { kind: "text" }, get: (r) => r.rail, mobileRole: "meta" },
  { key: "createdAt", header: "Submitted", type: { kind: "timestamp" },
    get: (r) => r.createdAt, sortable: true, mobileRole: "meta" },
];

// ── orders ────────────────────────────────────────────────────────────────
export type OrderRow = {
  id: string;
  symbol: string;
  side: string;
  type: string;
  status: string;
  requestedVolumeMinor: bigint;
  filledVolumeMinor: bigint;
  /** The fill price for a filled order; the trigger level for a resting one. */
  priceMinor: bigint | null;
  priceScale: number;
  origin: string;
  statusReason: string | null;
  placedAt: Date;
  closedAt: Date | null;
  accountNumber: string;
};

export const orderColumns: ColumnDef<OrderRow>[] = [
  { key: "id", header: "Order", type: { kind: "id" }, get: (r) => r.id.slice(-10),
    sticky: true, mobileRole: "title" },
  { key: "symbol", header: "Symbol", type: { kind: "text" }, get: (r) => r.symbol,
    sortable: true, filterable: false, mobileRole: "subtitle" },
  { key: "side", header: "Side", type: { kind: "enum", options: [
      { value: "BUY", label: "Buy", tone: "positive" },
      { value: "SELL", label: "Sell", tone: "negative" },
    ] }, get: (r) => r.side, sortable: true, filterable: true, mobileRole: "meta" },
  { key: "type", header: "Type", type: { kind: "enum", options: [
      { value: "MARKET", label: "Market" }, { value: "LIMIT", label: "Limit" },
      { value: "STOP", label: "Stop" }, { value: "STOP_LIMIT", label: "Stop limit" },
    ] }, get: (r) => r.type, sortable: true, filterable: true, mobileRole: "meta" },
  { key: "status", header: "Status", type: { kind: "enum", options: [
      { value: "ACCEPTED", label: "Accepted", tone: "neutral" },
      { value: "WORKING", label: "Working", tone: "accent" },
      { value: "PARTIALLY_FILLED", label: "Partially filled", tone: "warning" },
      { value: "FILLED", label: "Filled", tone: "positive" },
      { value: "CANCELLED", label: "Cancelled", tone: "neutral" },
      { value: "REJECTED", label: "Rejected", tone: "negative" },
      { value: "EXPIRED", label: "Expired", tone: "neutral" },
    ] }, get: (r) => r.status, sortable: true, filterable: true, mobileRole: "meta" },
  { key: "volume", header: "Volume", type: { kind: "number", decimals: 2 },
    get: (r) => Number(r.requestedVolumeMinor) / 100, sortable: true, mobileRole: "value",
    hint: "Lots. Only positions held two minutes or more count toward volume rebates." },
  { key: "filled", header: "Filled", type: { kind: "number", decimals: 2 },
    get: (r) => Number(r.filledVolumeMinor) / 100, defaultVisible: false },
  { key: "price", header: "Price", type: { kind: "money" },
    get: (r) => (r.priceMinor === null ? null : { minor: r.priceMinor, currency: "USD", scale: r.priceScale }),
    hint: "The fill price once filled; the limit or stop level while working." },
  { key: "origin", header: "Origin", type: { kind: "enum", options: [
      { value: "CLIENT", label: "You", tone: "neutral" },
      { value: "STOP_LOSS", label: "Stop loss", tone: "negative" },
      { value: "TAKE_PROFIT", label: "Take profit", tone: "positive" },
      { value: "STOP_OUT", label: "Stop-out", tone: "warning" },
    ] }, get: (r) => r.origin, filterable: true, mobileRole: "meta" },
  { key: "reason", header: "Reason", type: { kind: "text" }, get: (r) => r.statusReason, defaultVisible: false },
  { key: "account", header: "Account", type: { kind: "id" }, get: (r) => r.accountNumber, defaultVisible: false },
  { key: "placedAt", header: "Placed", type: { kind: "timestamp" }, get: (r) => r.placedAt, sortable: true, mobileRole: "meta" },
  { key: "closedAt", header: "Closed", type: { kind: "timestamp" }, get: (r) => r.closedAt, sortable: true, defaultVisible: false },
];

// ── positions ─────────────────────────────────────────────────────────────
export type PositionRow = {
  id: string;
  symbol: string;
  netVolumeMinor: bigint;
  averagePriceMinor: bigint;
  priceScale: number;
  unrealisedPnlMinor: bigint;
  marginMinor: bigint;
  stopLossMinor: bigint | null;
  takeProfitMinor: bigint | null;
  openedAt: Date;
  accountNumber: string;
};

export const positionColumns: ColumnDef<PositionRow>[] = [
  { key: "symbol", header: "Symbol", type: { kind: "text" }, get: (r) => r.symbol,
    sortable: true, sticky: true, mobileRole: "title" },
  { key: "side", header: "Direction", type: { kind: "enum", options: [
      { value: "LONG", label: "Long", tone: "positive" },
      { value: "SHORT", label: "Short", tone: "negative" },
    ] }, get: (r) => (r.netVolumeMinor >= 0n ? "LONG" : "SHORT"), mobileRole: "subtitle" },
  { key: "volume", header: "Net volume", type: { kind: "number", decimals: 2 },
    get: (r) => Math.abs(Number(r.netVolumeMinor)) / 100, sortable: true, mobileRole: "meta" },
  // A price is an amount in the quote currency at the INSTRUMENT's own scale —
  // 5 places for EURUSD, 2 for BTCUSD, 8 for SHIBUSD. A fixed column precision
  // printed every coin like a currency pair.
  { key: "avgPrice", header: "Avg price", type: { kind: "money" },
    get: (r) => ({ minor: r.averagePriceMinor, currency: "USD", scale: r.priceScale }), mobileRole: "meta" },
  { key: "sl", header: "Stop loss", type: { kind: "money" },
    get: (r) => (r.stopLossMinor === null ? null : { minor: r.stopLossMinor, currency: "USD", scale: r.priceScale }) },
  { key: "tp", header: "Take profit", type: { kind: "money" },
    get: (r) => (r.takeProfitMinor === null ? null : { minor: r.takeProfitMinor, currency: "USD", scale: r.priceScale }) },
  { key: "pnl", header: "Unrealised P&L", type: { kind: "signedMoney" },
    get: (r) => usd(r.unrealisedPnlMinor), sortable: true, mobileRole: "value" },
  { key: "margin", header: "Margin", type: { kind: "money" }, get: (r) => usd(r.marginMinor), sortable: true, mobileRole: "meta" },
  { key: "account", header: "Account", type: { kind: "id" }, get: (r) => r.accountNumber, defaultVisible: false },
  { key: "openedAt", header: "Opened", type: { kind: "timestamp" }, get: (r) => r.openedAt, sortable: true, mobileRole: "meta" },
];

// ── leverage requests ─────────────────────────────────────────────────────
export type LeverageRow = {
  id: string;
  status: string;
  originalLeverage: number;
  requestedLeverage: number;
  submittedAt: Date;
  processedAt: Date | null;
  reason: string | null;
  accountNumber: string;
};

export const leverageColumns: ColumnDef<LeverageRow>[] = [
  { key: "id", header: "Application", type: { kind: "id" }, get: (r) => r.id.slice(-10),
    sticky: true, mobileRole: "title" },
  { key: "account", header: "Account", type: { kind: "id" }, get: (r) => r.accountNumber, mobileRole: "subtitle" },
  { key: "originalLeverage", header: "From", type: { kind: "text" }, get: (r) => `1:${r.originalLeverage}`, mobileRole: "meta" },
  { key: "requestedLeverage", header: "To", type: { kind: "text" }, get: (r) => `1:${r.requestedLeverage}`, mobileRole: "meta" },
  // A leverage change is a RISK event. The reference showed before and after as
  // two bare numbers with nothing saying which way the risk moved.
  { key: "direction", header: "Risk", type: { kind: "enum", options: [
      { value: "INCREASE", label: "Increased", tone: "negative" },
      { value: "DECREASE", label: "Reduced", tone: "positive" },
      { value: "SAME", label: "Unchanged", tone: "neutral" },
    ] }, get: (r) =>
      r.requestedLeverage > r.originalLeverage ? "INCREASE"
      : r.requestedLeverage < r.originalLeverage ? "DECREASE" : "SAME",
    mobileRole: "value" },
  { key: "status", header: "Status", type: { kind: "enum", options: MOVEMENT_STATUS },
    get: (r) => r.status, sortable: true, filterable: true, mobileRole: "meta" },
  { key: "submittedAt", header: "Submitted", type: { kind: "timestamp" }, get: (r) => r.submittedAt, sortable: true, mobileRole: "meta" },
  { key: "processedAt", header: "Processed", type: { kind: "timestamp" }, get: (r) => r.processedAt, sortable: true },
  { key: "reason", header: "Reason", type: { kind: "text" }, get: (r) => r.reason, defaultVisible: false },
];
