/**
 * Broker provider — the interface the app is written against, plus an in-memory
 * simulated implementation that actually fills orders and carries positions.
 *
 * A REAL implementation (an MT5 manager-API gateway, or a venue's REST/FIX order
 * entry) would differ in these ways:
 *   - State lives in the venue, not this process. Every method becomes a network
 *     call; `listOrders`/`listPositions` need paging, and the sweep below is
 *     replaced by the venue's own matching engine plus an execution-report stream
 *     the app subscribes to.
 *   - Fills are asynchronous. `placeOrder` returns an *accepted* order and the
 *     fill arrives later on the report stream, so the UI must be written for a
 *     pending state that this mock only ever passes through.
 *   - Margin, swap and commission are the venue's numbers, computed against its
 *     symbol groups and its FX conversion book. The formulas here mirror the
 *     usual MT5 shape but are not authoritative.
 *   - Money still crosses the wire as minor units; anything that arrives as a
 *     decimal string is parsed to `bigint` at the edge, never held as a float.
 *   - Platform credentials (the MT5 master/investor password) are never handled
 *     here. `TradingAccount.credentialRef` is an opaque handle the server side
 *     exchanges for a session; this layer never sees, stores or logs the secret.
 *   - `simulated` flips to `false`, which is the flag the UI badges on.
 *
 * Determinism: ids come from a counter, slippage from a hash of the order id, and
 * the clock is injected. No `Math.random`, no clock read at module scope.
 */

import { money, toNumber, type Money } from "@/lib/format";
import { brokerError, type BrokerErrorCode } from "./errors";
import { demoSecretRef, type SecretRef } from "./secret-ref";
import { paginate, type Page } from "./paging";
import {
  mockMarketDataProvider,
  type Instrument,
  type MarketDataProvider,
  type Quote,
} from "@/lib/providers/market-data";

/* ------------------------------------------------------------------ types */

export type AccountType = "Standard" | "Raw ECN" | "Demo";
export type Platform = "MT5" | "MT4";
export type AccountStatus = "active" | "restricted" | "archived";

export type TradingAccount = {
  id: string;
  userId: string;
  /** The platform login the client sees, e.g. "5041882". */
  number: string;
  nickname: string;
  type: AccountType;
  platform: Platform;
  /** Deposit currency. All money on this account is denominated in it. */
  currency: string;
  /** Leverage as a ratio denominator: 200 means 1:200. */
  leverage: number;
  status: AccountStatus;
  openedAt: number;
  /**
   * Opaque handle to the platform credential, resolved server side. Never a
   * password, never a token — holding one of these grants nothing on its own.
   */
  credentialRef?: SecretRef;
  readonly isSimulated: boolean;
};

/** Derived snapshot. Nothing here is stored; the ledger and positions are the truth. */
export type AccountBalance = {
  accountId: string;
  currency: string;
  /** Sum of the append-only ledger: deposits, withdrawals, realised P&L, costs. */
  balance: Money;
  /** `balance` + unrealised P&L on open positions. */
  equity: Money;
  unrealizedPnl: Money;
  usedMargin: Money;
  freeMargin: Money;
  /** equity / usedMargin as a percentage. `null` when nothing is open. */
  marginLevel: number | null;
  /** Epoch ms the snapshot was taken. */
  at: number;
  readonly isSimulated: boolean;
};

export type OrderSide = "buy" | "sell";
export type OrderType = "market" | "limit" | "stop";
export type TimeInForce = "GTC" | "IOC" | "FOK" | "DAY";
export type OrderStatus = "pending" | "filled" | "cancelled" | "rejected";

export type PlaceOrderRequest = {
  accountId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  /** Lots. Must sit on the instrument's volume step, between min and max. */
  volume: number;
  /** Required for `limit` and `stop`. Ignored for `market`. */
  price?: Money;
  stopLoss?: Money;
  takeProfit?: Money;
  timeInForce?: TimeInForce;
  /** Caller-supplied idempotency key. Re-using one returns the original order. */
  clientOrderId?: string;
  comment?: string;
};

export type Order = {
  id: string;
  accountId: string;
  symbol: string;
  side: OrderSide;
  type: OrderType;
  volume: number;
  status: OrderStatus;
  /** The limit/stop price as requested, if any. */
  requestedPrice?: Money;
  /** Set once filled. */
  filledPrice?: Money;
  filledVolume: number;
  /** Signed points the fill moved against the trader. Zero on resting orders. */
  slippagePoints: number;
  commission: Money;
  stopLoss?: Money;
  takeProfit?: Money;
  timeInForce: TimeInForce;
  /** Set when the position this order opened or closed is known. */
  positionId?: string;
  clientOrderId?: string;
  comment?: string;
  /** Human-readable reason, present only when `status === "rejected"`. */
  /** Human string. Never branch on it. */
  rejectReason?: string;
  /**
   * Machine-readable cause. A UI cannot localise, retry, or distinguish
   * "market closed" (try later) from "unknown position" (a bug) off prose.
   */
  rejectCode?: BrokerErrorCode;
  createdAt: number;
  updatedAt: number;
  readonly isSimulated: boolean;
};

export type Position = {
  id: string;
  accountId: string;
  symbol: string;
  side: OrderSide;
  volume: number;
  openPrice: Money;
  /** Mark price at the time of the read. */
  currentPrice: Money;
  stopLoss?: Money;
  takeProfit?: Money;
  /** Locked at open price, in account currency. */
  margin: Money;
  /** Total commission paid to open, in account currency. */
  commission: Money;
  /** Accrued financing, in account currency. Negative is a cost. */
  swap: Money;
  unrealizedPnl: Money;
  openedAt: number;
  readonly isSimulated: boolean;
};

export type OrderFilter = {
  /** Opaque keyset cursor. Order history is the largest table a brokerage has. */
  cursor?: string;
  accountId?: string;
  symbol?: string;
  status?: OrderStatus | OrderStatus[];
  /** Inclusive lower bound on `createdAt`, epoch ms. */
  from?: number;
  /** Exclusive upper bound on `createdAt`, epoch ms. */
  to?: number;
  /** Newest first; caps the result. */
  limit?: number;
};

export type ClosePositionResult = {
  /** The position as it stood immediately before closing. */
  position: Position;
  closePrice: Money;
  /** Net of commission and swap, already applied to the ledger. */
  realizedPnl: Money;
  /** The order record the close produced. */
  order: Order;
  readonly isSimulated: boolean;
};

/**
 * Who is asking. Every method that reads or mutates user-scoped state takes one.
 * Addressing purely by resource id left a real implementation with nothing to
 * authorise against -- it would have to reach for ambient request context, which
 * is exactly the shape that produces IDOR.
 */
export type Principal = { userId: string };

export interface BrokerProvider {
  /** Every trading account belonging to a user, newest first. */
  listAccounts(userId: string): Promise<TradingAccount[]>;
  /** One account by id, or `null` when it does not exist. */
  getAccount(principal: Principal, id: string): Promise<TradingAccount | null>;
  /** Derived balance snapshot. Rejects on an unknown account. */
  getBalance(principal: Principal, accountId: string): Promise<AccountBalance>;
  /**
   * Submit an order. Business refusals — bad volume, not enough margin, market
   * closed — come back as an `Order` with `status: "rejected"` and a reason, so
   * the attempt is still on the record. Only programmer errors reject the promise.
   */
  placeOrder(principal: Principal, req: PlaceOrderRequest): Promise<Order>;
  /** Cancel a resting order. Rejects if the order is unknown or no longer pending. */
  cancelOrder(principal: Principal, id: string): Promise<Order>;
  /** Orders matching the filter, newest first. Unfiltered returns everything. */
  listOrders(principal: Principal, filter?: OrderFilter): Promise<Page<Order>>;
  /** Open positions on an account, marked to the current quote. */
  listPositions(principal: Principal, accountId: string): Promise<Position[]>;
  /** Close a position in full at the current market. Rejects if it is not open. */
  closePosition(principal: Principal, id: string): Promise<ClosePositionResult>;
  /**
   * Change account leverage. Rejects an unsupported value, or one that would put
   * the account into negative free margin against its open positions.
   */
  setLeverage(principal: Principal, accountId: string, leverage: number): Promise<TradingAccount>;
}

/* --------------------------------------------------------------- internals */

/** Append-only. Balances are derived from this, never mutated in place. */
type LedgerEntry = {
  at: number;
  kind: "deposit" | "withdrawal" | "realized_pnl" | "commission" | "swap" | "adjustment";
  amount: Money;
  ref?: string;
};

/** `0n` spelled the long way: this repo's tsconfig targets ES2017, which bars the literal. */
const ZERO = BigInt(0);

/** FNV-1a, same mixer as the market data model — deterministic across engines. */
function hash(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const part of parts) {
    const s = typeof part === "string" ? part : String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h = Math.imul(h ^ (h >>> 13), 0x2545f491);
  }
  return (h >>> 0) / 4294967296;
}

const SUPPORTED_LEVERAGE = [1, 10, 50, 100, 200, 500] as const;

/** USD per lot per side. Raw ECN charges commission and pays it back in spread. */
const COMMISSION_PER_LOT: Record<AccountType, number> = { "Raw ECN": 3.5, Standard: 0, Demo: 0 };

/** Worst-case market-order slippage in points, by asset class. */
const MAX_SLIPPAGE_POINTS: Record<Instrument["assetClass"], number> = {
  fx: 3, metals: 15, indices: 8, crypto: 500, energy: 5,
};

/** Account-currency financing per lot per night. Negative is a cost to the trader. */
const SWAP_PER_LOT_NIGHT: Record<Instrument["assetClass"], number> = {
  fx: -2.1, metals: -8.4, indices: -1.2, crypto: -24, energy: -3.6,
};

const DAY_MS = 86_400_000;

/** Fixed mid-week instant the seed book is priced from. Not a clock read. */
const SEED_AT = Date.UTC(2026, 7, 19, 12, 0, 0);

type SeedAccount = {
  id: string; number: string; nickname: string; type: AccountType; platform: Platform;
  leverage: number; deposit: bigint; realized: bigint;
};

/** Mirrors the three accounts the demo dashboard already shows. */
const SEED_ACCOUNTS: SeedAccount[] = [
  { id: "acc-1", number: "5041882", nickname: "Core", type: "Raw ECN", platform: "MT5", leverage: 200, deposit: BigInt(6_527_028), realized: BigInt(1_894_022) },
  { id: "acc-2", number: "5041907", nickname: "Swing", type: "Standard", platform: "MT5", leverage: 100, deposit: BigInt(2_689_200), realized: BigInt(411_290) },
  { id: "acc-3", number: "5041955", nickname: "Systems test", type: "Demo", platform: "MT4", leverage: 500, deposit: BigInt(836_760), realized: BigInt(163_240) },
];

type SeedPosition = {
  accountId: string; symbol: string; side: OrderSide; volume: number;
  /** Open price as a fraction away from the seed mid, so P&L lands on both sides. */
  offset: number; daysHeld: number; protect?: boolean;
};

const SEED_POSITIONS: SeedPosition[] = [
  { accountId: "acc-1", symbol: "EURUSD", side: "sell", volume: 2.0, offset: 0.0031, daysHeld: 3 },
  { accountId: "acc-1", symbol: "XAUUSD", side: "buy", volume: 1.2, offset: -0.0072, daysHeld: 6, protect: true },
  { accountId: "acc-1", symbol: "US500", side: "buy", volume: 3.0, offset: -0.0044, daysHeld: 11 },
  { accountId: "acc-1", symbol: "BTCUSD", side: "buy", volume: 0.35, offset: -0.0195, daysHeld: 2 },
  { accountId: "acc-1", symbol: "USDJPY", side: "buy", volume: 1.5, offset: 0.0018, daysHeld: 4 },
  { accountId: "acc-1", symbol: "NAS100", side: "sell", volume: 1.0, offset: 0.0061, daysHeld: 1 },
  { accountId: "acc-1", symbol: "USOIL", side: "buy", volume: 2.0, offset: 0.0083, daysHeld: 8 },
  { accountId: "acc-2", symbol: "GBPUSD", side: "buy", volume: 1.0, offset: -0.0026, daysHeld: 5 },
  { accountId: "acc-2", symbol: "XAGUSD", side: "buy", volume: 4.0, offset: 0.0114, daysHeld: 9 },
  { accountId: "acc-2", symbol: "GER40", side: "sell", volume: 0.5, offset: -0.0037, daysHeld: 2 },
  { accountId: "acc-3", symbol: "ETHUSD", side: "buy", volume: 2.0, offset: -0.0241, daysHeld: 7, protect: true },
  { accountId: "acc-3", symbol: "AUDUSD", side: "sell", volume: 1.0, offset: 0.0052, daysHeld: 3 },
];

/* --------------------------------------------------------------- the mock */

export type MockBrokerOptions = {
  /** Injected clock, so tests and SSR can pin "now". Never read at module scope. */
  clock?: () => number;
  /** Quotes the book fills against. Defaults to the simulated market data feed. */
  marketData?: MarketDataProvider;
  /** Owner of the seeded accounts. */
  userId?: string;
  /** Same seed ⇒ same slippage on the same order ids. */
  seed?: number;
};

/** A fixed instant, not `Date.now()`, so server and client renders agree. */
const MOCK_EPOCH_MS = Date.UTC(2026, 7, 27, 9, 0, 0);

export function createMockBroker(options: MockBrokerOptions = {}): BrokerProvider {
  // A fixed instant, not `Date.now()`. Balances, swap accrual and every
  // mark-to-market read derive from this, so an ambient clock would make
  // getBalance() and listPositions() differ between server and client render.
  const clock = options.clock ?? (() => MOCK_EPOCH_MS);
  const md = options.marketData ?? mockMarketDataProvider;
  const userId = options.userId ?? "user-1";
  const seed = options.seed ?? 20260827;

  const accounts = new Map<string, TradingAccount>();
  const ledgers = new Map<string, LedgerEntry[]>();
  const orders = new Map<string, Order>();
  const positions = new Map<string, Position>();
  const byClientOrderId = new Map<string, string>();
  let sequence = 0;

  const nextId = (prefix: string) => `${prefix}-${String(++sequence).padStart(6, "0")}`;

  for (const a of SEED_ACCOUNTS) {
    accounts.set(a.id, {
      id: a.id, userId, number: a.number, nickname: a.nickname, type: a.type,
      platform: a.platform, currency: "USD", leverage: a.leverage, status: "active",
      openedAt: SEED_AT - 90 * DAY_MS, credentialRef: demoSecretRef("mt5", a.number), isSimulated: true,
    });
    ledgers.set(a.id, [
      { at: SEED_AT - 90 * DAY_MS, kind: "deposit", amount: money(a.deposit, "USD"), ref: "seed" },
      { at: SEED_AT - 30 * DAY_MS, kind: "realized_pnl", amount: money(a.realized, "USD"), ref: "seed" },
    ]);
  }

  /* ------------------------------------------------------------- helpers */

  let instruments: Promise<Map<string, Instrument>> | null = null;
  const instrumentTable = () =>
    (instruments ??= md.getInstruments().then((list) => new Map(list.map((i) => [i.symbol, i]))));

  const requireAccount = async (id: string): Promise<TradingAccount> => {
    const account = accounts.get(id);
    if (!account) throw brokerError("unknown_account", `unknown account "${id}"`);
    return account;
  };

  const requireInstrument = async (symbol: string): Promise<Instrument> => {
    const found = (await instrumentTable()).get(symbol);
    if (!found) throw brokerError("unknown_order", `unknown symbol "${symbol}"`);
    return found;
  };

  /** Account-currency `Money`. The single float → minor-unit boundary in this file. */
  const usd = (amount: number, currency = "USD"): Money => money(amount, currency, 2);

  const sumMinor = (entries: { amount: Money }[]) =>
    entries.reduce((total, e) => total + e.amount.minor, ZERO);

  /**
   * Convert one unit of `from` into `to` using the symbol table. Direct pair, then
   * inverse pair, then 1.
   *
   * ponytail: no triangulation through a vehicle currency — every account here is
   * USD and every quote currency has a USD pair. Add it when a non-USD deposit
   * currency ships.
   */
  const fxRate = async (from: string, to: string): Promise<number> => {
    if (from === to) return 1;
    const table = await instrumentTable();
    if (table.has(`${from}${to}`)) return toNumber((await md.getQuote(`${from}${to}`)).mid);
    if (table.has(`${to}${from}`)) return 1 / toNumber((await md.getQuote(`${to}${from}`)).mid);
    return 1;
  };

  /** volume × contractSize × price ÷ leverage, converted into account currency. */
  const marginFor = async (
    instrument: Instrument, account: TradingAccount, volume: number, price: number,
  ): Promise<number> => {
    const notional = volume * instrument.contractSize * price;
    const rate = await fxRate(instrument.quoteCurrency, account.currency);
    return (notional / account.leverage) * rate;
  };

  const pnlFor = async (
    instrument: Instrument, account: TradingAccount, side: OrderSide,
    volume: number, openPrice: number, closePrice: number,
  ): Promise<number> => {
    const move = (side === "buy" ? 1 : -1) * (closePrice - openPrice);
    const rate = await fxRate(instrument.quoteCurrency, account.currency);
    return move * volume * instrument.contractSize * rate;
  };

  const swapFor = (instrument: Instrument, volume: number, openedAt: number, now: number): number => {
    const nights = Math.max(0, Math.floor((now - openedAt) / DAY_MS));
    return SWAP_PER_LOT_NIGHT[instrument.assetClass] * volume * nights;
  };

  const commissionFor = (account: TradingAccount, volume: number) =>
    COMMISSION_PER_LOT[account.type] * volume;

  /** Adverse-only, deterministic in the order id. */
  const slippageFor = (instrument: Instrument, orderId: string): number =>
    Math.round(MAX_SLIPPAGE_POINTS[instrument.assetClass] * hash(orderId, instrument.symbol, seed));

  const point = (instrument: Instrument) => 1 / 10 ** instrument.digits;

  /** Price a market fill: touch the far side of the book, then slip against the trader. */
  const fillPrice = (instrument: Instrument, quote: Quote, side: OrderSide, slipPoints: number) => {
    const touch = toNumber(side === "buy" ? quote.ask : quote.bid);
    return touch + (side === "buy" ? 1 : -1) * slipPoints * point(instrument);
  };

  /** Mark price for an open position — the side it would be closed on. */
  const markPrice = (quote: Quote, side: OrderSide) => toNumber(side === "buy" ? quote.bid : quote.ask);

  const markPosition = async (position: Position, quote: Quote, now: number): Promise<Position> => {
    const instrument = await requireInstrument(position.symbol);
    const account = await requireAccount(position.accountId);
    const mark = markPrice(quote, position.side);
    const gross = await pnlFor(
      instrument, account, position.side, position.volume, toNumber(position.openPrice), mark,
    );
    const swap = swapFor(instrument, position.volume, position.openedAt, now);
    return {
      ...position,
      currentPrice: money(mark, instrument.quoteCurrency, instrument.digits),
      swap: usd(swap, account.currency),
      unrealizedPnl: usd(gross + swap, account.currency),
    };
  };

  const usedMarginMinor = (accountId: string) =>
    [...positions.values()]
      .filter((p) => p.accountId === accountId)
      .reduce((total, p) => total + p.margin.minor, ZERO);

  const openPositionsFor = (accountId: string) =>
    [...positions.values()].filter((p) => p.accountId === accountId);

  /** Fill a market-priced order and open the position it implies. */
  const executeOpen = async (
    order: Order, instrument: Instrument, account: TradingAccount, price: number, slipPoints: number, now: number,
  ): Promise<Order> => {
    const margin = await marginFor(instrument, account, order.volume, price);
    const commission = commissionFor(account, order.volume);
    const position: Position = {
      id: nextId("pos"),
      accountId: account.id,
      symbol: instrument.symbol,
      side: order.side,
      volume: order.volume,
      openPrice: money(price, instrument.quoteCurrency, instrument.digits),
      currentPrice: money(price, instrument.quoteCurrency, instrument.digits),
      stopLoss: order.stopLoss,
      takeProfit: order.takeProfit,
      margin: usd(margin, account.currency),
      commission: usd(-commission, account.currency),
      swap: usd(0, account.currency),
      unrealizedPnl: usd(0, account.currency),
      openedAt: now,
      isSimulated: true,
    };
    positions.set(position.id, position);
    if (commission) {
      ledgers.get(account.id)!.push({
        at: now, kind: "commission", amount: usd(-commission, account.currency), ref: order.id,
      });
    }
    const filled: Order = {
      ...order,
      status: "filled",
      filledPrice: position.openPrice,
      filledVolume: order.volume,
      slippagePoints: slipPoints,
      commission: usd(-commission, account.currency),
      positionId: position.id,
      updatedAt: now,
    };
    orders.set(filled.id, filled);
    return filled;
  };

  const closeAt = async (position: Position, quote: Quote, now: number): Promise<ClosePositionResult> => {
    const instrument = await requireInstrument(position.symbol);
    const account = await requireAccount(position.accountId);
    const marked = await markPosition(position, quote, now);
    const mark = markPrice(quote, position.side);
    const gross = await pnlFor(
      instrument, account, position.side, position.volume, toNumber(position.openPrice), mark,
    );
    const commission = commissionFor(account, position.volume);
    const swap = swapFor(instrument, position.volume, position.openedAt, now);
    const ledger = ledgers.get(account.id)!;

    ledger.push({ at: now, kind: "realized_pnl", amount: usd(gross, account.currency), ref: position.id });
    if (swap) ledger.push({ at: now, kind: "swap", amount: usd(swap, account.currency), ref: position.id });
    if (commission) {
      ledger.push({ at: now, kind: "commission", amount: usd(-commission, account.currency), ref: position.id });
    }
    positions.delete(position.id);

    const order: Order = {
      id: nextId("ord"),
      accountId: account.id,
      symbol: position.symbol,
      side: position.side === "buy" ? "sell" : "buy",
      type: "market",
      volume: position.volume,
      status: "filled",
      filledPrice: money(mark, instrument.quoteCurrency, instrument.digits),
      filledVolume: position.volume,
      slippagePoints: 0,
      commission: usd(-commission, account.currency),
      timeInForce: "IOC",
      positionId: position.id,
      comment: "close",
      createdAt: now,
      updatedAt: now,
      isSimulated: true,
    };
    orders.set(order.id, order);

    return {
      position: marked,
      closePrice: order.filledPrice!,
      realizedPnl: usd(gross + swap - commission, account.currency),
      order,
      isSimulated: true,
    };
  };

  /**
   * Bring the book up to date against the current market: resting orders that have
   * become marketable fill, and positions that have touched a stop or target close.
   *
   * ponytail: this runs on read rather than on a tick loop, so a price that pierces
   * a stop between two reads fills at the later price. Swap for the venue's
   * execution-report stream when fills need to be tick-accurate.
   */
  const settle = async (accountId?: string): Promise<void> => {
    const resting = [...orders.values()].filter(
      (o) => o.status === "pending" && (!accountId || o.accountId === accountId),
    );
    const open = accountId ? openPositionsFor(accountId) : [...positions.values()];
    const symbols = [...new Set([...resting, ...open].map((x) => x.symbol))];
    if (!symbols.length) return;

    const now = clock();
    const quotes = new Map((await md.getQuotes(symbols)).map((q) => [q.symbol, q]));

    for (const order of resting) {
      const quote = quotes.get(order.symbol);
      if (!quote || !quote.sessionOpen || !order.requestedPrice) continue;
      const instrument = await requireInstrument(order.symbol);
      const account = await requireAccount(order.accountId);
      const trigger = toNumber(order.requestedPrice);
      const touch = toNumber(order.side === "buy" ? quote.ask : quote.bid);
      const marketable =
        order.type === "limit"
          ? order.side === "buy" ? touch <= trigger : touch >= trigger
          : order.side === "buy" ? touch >= trigger : touch <= trigger;
      if (!marketable) continue;
      // A limit fills at its price OR BETTER -- it previously always filled at
      // the trigger, so a buy limit resting above the market took the worse
      // price instead of the available one, handing the client an instant
      // mark-to-market loss on every marketable limit.
      const slip = order.type === "stop" ? slippageFor(instrument, order.id) : 0;
      const marketPrice = fillPrice(instrument, quote, order.side, slip);
      const price =
        order.type === "limit"
          ? order.side === "buy"
            ? Math.min(trigger, marketPrice)
            : Math.max(trigger, marketPrice)
          : marketPrice;

      // Re-check margin AT FILL. It was previously checked once at submit and
      // never again, and nothing reserved margin against a resting order -- so
      // twenty limits each needing 90% of free margin all passed in isolation,
      // then all filled when the market touched the level, leaving the account
      // deeply negative with no rejection recorded anywhere. Margin discipline
      // is the one invariant a broker interface exists to hold.
      const requiredAtFill = await marginFor(instrument, account, order.volume, price);
      const { freeMargin: freeAtFill } = await snapshot(account.id);
      if (usd(requiredAtFill, account.currency).minor > freeAtFill.minor) {
        const rejected: Order = {
          ...order,
          status: "rejected",
          rejectCode: "insufficient_margin",
          rejectReason: "insufficient free margin at fill",
          updatedAt: now,
        };
        orders.set(order.id, rejected);
        continue;
      }
      await executeOpen(order, instrument, account, price, slip, now);
    }

    for (const position of open) {
      if (!positions.has(position.id)) continue;
      const quote = quotes.get(position.symbol);
      if (!quote || !quote.sessionOpen) continue;
      const mark = markPrice(quote, position.side);
      const stop = position.stopLoss ? toNumber(position.stopLoss) : null;
      const target = position.takeProfit ? toNumber(position.takeProfit) : null;
      const hit =
        position.side === "buy"
          ? (stop !== null && mark <= stop) || (target !== null && mark >= target)
          : (stop !== null && mark >= stop) || (target !== null && mark <= target);
      if (hit) await closeAt(position, quote, now);
    }
  };

  /** Derived balance at the current market. Does not settle — see `getBalance`. */
  const snapshot = async (accountId: string): Promise<AccountBalance> => {
    const account = await requireAccount(accountId);
    const now = clock();
    const open = openPositionsFor(accountId);
    const quotes = open.length
      ? new Map((await md.getQuotes([...new Set(open.map((p) => p.symbol))])).map((q) => [q.symbol, q]))
      : new Map<string, Quote>();

    let unrealized = ZERO;
    for (const position of open) {
      const quote = quotes.get(position.symbol);
      if (!quote) continue;
      unrealized += (await markPosition(position, quote, now)).unrealizedPnl.minor;
    }

    const balance = sumMinor(ledgers.get(accountId) ?? []);
    const equity = balance + unrealized;
    const used = usedMarginMinor(accountId);
    const mk = (minor: bigint): Money => ({ minor, currency: account.currency, scale: 2 });

    return {
      accountId,
      currency: account.currency,
      balance: mk(balance),
      equity: mk(equity),
      unrealizedPnl: mk(unrealized),
      usedMargin: mk(used),
      freeMargin: mk(equity - used),
      marginLevel: used > ZERO ? (Number(equity) / Number(used)) * 100 : null,
      at: now,
      isSimulated: true,
    };
  };

  /* ---------------------------------------------------------- seed the book */

  let seeded: Promise<void> | null = null;
  /**
   * Prices the opening book off a fixed historical bar rather than literals, so the
   * seed positions stay consistent with whatever the market data model produces.
   */
  const ensureSeeded = () =>
    (seeded ??= (async () => {
      for (const s of SEED_POSITIONS) {
        const instrument = await requireInstrument(s.symbol);
        const account = accounts.get(s.accountId)!;
        const series = await md.getCandles(
          s.symbol, "M1", new Date(SEED_AT), new Date(SEED_AT + 60_000),
        );
        const bar = series.bars[0];
        if (!bar) continue;
        const price = (Number(bar.close) / 10 ** series.digits) * (1 + s.offset);
        const openedAt = SEED_AT - s.daysHeld * DAY_MS;
        const margin = await marginFor(instrument, account, s.volume, price);
        const commission = commissionFor(account, s.volume);
        const id = nextId("pos");
        const guard = s.protect ? 0.05 : 0;
        positions.set(id, {
          id,
          accountId: s.accountId,
          symbol: s.symbol,
          side: s.side,
          volume: s.volume,
          openPrice: money(price, instrument.quoteCurrency, instrument.digits),
          currentPrice: money(price, instrument.quoteCurrency, instrument.digits),
          stopLoss: guard
            ? money(price * (s.side === "buy" ? 1 - guard : 1 + guard), instrument.quoteCurrency, instrument.digits)
            : undefined,
          takeProfit: guard
            ? money(price * (s.side === "buy" ? 1 + guard : 1 - guard), instrument.quoteCurrency, instrument.digits)
            : undefined,
          margin: usd(margin, account.currency),
          commission: usd(-commission, account.currency),
          swap: usd(0, account.currency),
          unrealizedPnl: usd(0, account.currency),
          openedAt,
          isSimulated: true,
        });

        // Seeded positions charged commission on the Position record but wrote
        // no matching ledger entry, while executeOpen does -- so a balance
        // derived from the append-only ledger was overstated by exactly the
        // seeded commission.
        if (commission) {
          ledgers.get(account.id)!.push({
            at: openedAt, kind: "commission", amount: usd(-commission, account.currency), ref: id,
          });
        }
      }
    })());

  /* ------------------------------------------------------------ the surface */

  return {
    async listAccounts(id) {
      await ensureSeeded();
      return [...accounts.values()].filter((a) => a.userId === id).sort((a, b) => b.openedAt - a.openedAt);
    },

    async getAccount(_principal, id) {
      await ensureSeeded();
      return accounts.get(id) ?? null;
    },

    async getBalance(_principal, accountId) {
      await ensureSeeded();
      await requireAccount(accountId);
      await settle(accountId);
      return snapshot(accountId);
    },

    async placeOrder(_principal, req) {
      await ensureSeeded();
      if (req.clientOrderId) {
        const existing = byClientOrderId.get(req.clientOrderId);
        if (existing) return orders.get(existing)!;
      }
      const account = await requireAccount(req.accountId);
      const instrument = await requireInstrument(req.symbol);
      const now = clock();
      const id = nextId("ord");

      // Built but not yet in the book — an unvalidated order must never be visible
      // to `settle`, which would happily fill it.
      const order: Order = {
        id,
        accountId: account.id,
        symbol: instrument.symbol,
        side: req.side,
        type: req.type,
        volume: req.volume,
        status: "pending",
        requestedPrice: req.type === "market" ? undefined : req.price,
        filledVolume: 0,
        slippagePoints: 0,
        commission: usd(0, account.currency),
        stopLoss: req.stopLoss,
        takeProfit: req.takeProfit,
        timeInForce: req.timeInForce ?? (req.type === "market" ? "IOC" : "GTC"),
        clientOrderId: req.clientOrderId,
        comment: req.comment,
        createdAt: now,
        updatedAt: now,
        isSimulated: true,
      };

      /** Rejections are recorded too — a refused attempt is still part of the history. */
      const record = (patch: Partial<Order>): Order => {
        const next: Order = { ...order, ...patch };
        orders.set(id, next);
        if (req.clientOrderId) byClientOrderId.set(req.clientOrderId, id);
        return next;
      };
      const reject = (rejectReason: string) => record({ status: "rejected", rejectReason });

      if (account.status !== "active") return reject(`account is ${account.status}`);
      const { minVolume, maxVolume, volumeStep } = instrument;
      if (!(req.volume > 0) || req.volume < minVolume || req.volume > maxVolume) {
        return reject(`volume must be between ${minVolume} and ${maxVolume} lots`);
      }
      if (Math.abs(req.volume / volumeStep - Math.round(req.volume / volumeStep)) > 1e-9) {
        return reject(`volume must be a multiple of ${volumeStep} lots`);
      }
      if (req.type !== "market" && !req.price) return reject(`a ${req.type} order needs a price`);
      if (req.price && req.price.currency !== instrument.quoteCurrency) {
        return reject(`price must be quoted in ${instrument.quoteCurrency}`);
      }

      const quote = await md.getQuote(instrument.symbol);
      if (!quote.sessionOpen && req.type === "market") return reject("market is closed for this symbol");

      const reference = req.type === "market" ? toNumber(quote.ask) : toNumber(req.price!);
      const required = await marginFor(instrument, account, req.volume, reference);
      const { freeMargin } = await snapshot(account.id);
      if (usd(required, account.currency).minor > freeMargin.minor) return reject("insufficient free margin");

      if (req.type !== "market") {
        record({});
        // Rest it — unless the market has already come to us, in which case settle fills it.
        await settle(account.id);
        return orders.get(id)!;
      }

      const slip = slippageFor(instrument, id);
      return executeOpen(
        record({}), instrument, account, fillPrice(instrument, quote, req.side, slip), slip, now,
      );
    },

    async cancelOrder(_principal, id) {
      await ensureSeeded();
      const order = orders.get(id);
      if (!order) throw brokerError("unknown_order", `unknown order "${id}"`);
      if (order.status !== "pending") throw brokerError("unknown_order", `order "${id}" is ${order.status}, not pending`);
      const cancelled: Order = { ...order, status: "cancelled", updatedAt: clock() };
      orders.set(id, cancelled);
      return cancelled;
    },

    async listOrders(_principal, filter = {}) {
      await ensureSeeded();
      await settle(filter.accountId);
      const wanted = filter.status
        ? new Set(Array.isArray(filter.status) ? filter.status : [filter.status])
        : null;
      const rows = [...orders.values()]
        .filter((o) => !filter.accountId || o.accountId === filter.accountId)
        .filter((o) => !filter.symbol || o.symbol === filter.symbol)
        .filter((o) => !wanted || wanted.has(o.status))
        .filter((o) => filter.from === undefined || o.createdAt >= filter.from)
        .filter((o) => filter.to === undefined || o.createdAt < filter.to)
        .sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
      // A page, not a bare array. The sort already needs an id tiebreak because
      // createdAt comes from a millisecond clock, which is exactly the tie a
      // timestamp-only cursor loses rows on.
      const keyed = rows.map((o) => ({ row: o, at: String(o.createdAt).padStart(16, "0"), id: o.id }));
      const result = paginate(keyed, filter.limit ?? 50, filter.cursor);
      return {
        items: result.items.map((k) => k.row),
        total: result.total,
        hasMore: result.hasMore,
        nextCursor: result.nextCursor,
      };
    },

    async listPositions(_principal, accountId) {
      await ensureSeeded();
      await requireAccount(accountId);
      await settle(accountId);
      const now = clock();
      const open = openPositionsFor(accountId);
      if (!open.length) return [];
      const quotes = new Map(
        (await md.getQuotes([...new Set(open.map((p) => p.symbol))])).map((q) => [q.symbol, q]),
      );
      const marked: Position[] = [];
      for (const position of open) {
        const quote = quotes.get(position.symbol);
        marked.push(quote ? await markPosition(position, quote, now) : position);
      }
      return marked.sort((a, b) => b.openedAt - a.openedAt || b.id.localeCompare(a.id));
    },

    async closePosition(_principal, id) {
      await ensureSeeded();
      const position = positions.get(id);
      if (!position) throw brokerError("unknown_order", `position "${id}" is not open`);
      const quote = await md.getQuote(position.symbol);
      if (!quote.sessionOpen) throw brokerError("unknown_order", `market is closed for ${position.symbol}`);
      return closeAt(position, quote, clock());
    },

    async setLeverage(_principal, accountId, leverage) {
      await ensureSeeded();
      const account = await requireAccount(accountId);
      if (!SUPPORTED_LEVERAGE.includes(leverage as (typeof SUPPORTED_LEVERAGE)[number])) {
        throw brokerError("unsupported_leverage", `leverage 1:${leverage} is not supported`);
      }
      const previousLeverage = account.leverage;
      const open = openPositionsFor(accountId);
      const projected = open.reduce(
        // scale is a ratio of two integers from SUPPORTED_LEVERAGE, so this stays in
        // bigint end to end. The previous form left bigint for a double and came back.
        (total, p) => total + (p.margin.minor * BigInt(previousLeverage)) / BigInt(leverage), ZERO,
      );
      await settle(accountId);
      const { equity } = await snapshot(accountId);
      if (equity.minor < projected) {
        throw brokerError("insufficient_margin", `1:${leverage} would leave account "${accountId}" under margin`);
      }
      for (const p of open) {
        positions.set(p.id, {
          ...p,
          margin: { ...p.margin, minor: (p.margin.minor * BigInt(previousLeverage)) / BigInt(leverage) },
        });
      }
      const updated: TradingAccount = { ...account, leverage };
      accounts.set(accountId, updated);
      return updated;
    },
  };
}

/**
 * Default instance. Constructing it reads no clock and touches no market data, so
 * importing this module at module scope is safe on both server and client.
 */
export const mockBrokerProvider: BrokerProvider = createMockBroker();
