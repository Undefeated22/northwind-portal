/**
 * Crypto funding rails, behind one interface. USDT / USDC / BTC / ETH only,
 * per the settled build decision — no card, wire or instant-pay rails.
 *
 * THIS PROVIDER NEVER MOVES REAL FUNDS. Nothing here touches a chain, a
 * custodian, or a balance. Every address it hands out is a marked placeholder
 * (`DEMO` in the string) and every value it returns carries `isSimulated: true`.
 *
 * A REAL implementation (Fireblocks, BitGo, Circle, or a custody desk) has to
 * differ in these ways:
 *  - `generateDepositAddress` asks the custodian to derive an account-scoped
 *    address, persists the address→account mapping, and re-serves the stored
 *    one. It is never re-derived from inputs and never computed client-side.
 *  - Quotes are priced from a live fee oracle and genuinely expire; the fee
 *    table here is static. `quoteWithdrawal` must also run balance, AML and
 *    velocity checks, which this mock does not model.
 *  - `submitWithdrawal` is idempotent on the caller's key at the custodian
 *    (not just locally), needs an approval quorum plus a travel-rule payload,
 *    and returns before broadcast — the tx hash appears later.
 *  - `getTransactionStatus` reads confirmations from a node or indexer, and
 *    must handle reorgs (confirmations can go down).
 *  - `verifyWebhook` does a constant-time HMAC-SHA256 over the *raw* request
 *    body with the secret resolved from the vault by `secretRef`, plus a
 *    timestamp window to reject replays. The digest here is not cryptographic.
 *
 * Money is minor units + ticker throughout. Note the `currency` on these
 * `Money` values is an asset ticker, not ISO 4217 — render with `formatAmount`
 * (ticker in the column header), not `formatMoney`.
 */

import { ASSETS, assetById, demoAddress } from "@/lib/demo/funding";
import type { Asset } from "@/lib/demo/funding";
import { z } from "zod";
import { createHash, timingSafeEqual } from "node:crypto";
import { money, type Money } from "@/lib/format";
import { paginate, type Page } from "./paging";
import { paymentError } from "./errors";

export type CryptoAsset = Asset["id"];
/** Network identifier as listed by `getSupportedAssets` — e.g. `TRC20`. */
export type NetworkId = string;
/** Opaque transaction handle. Never parse it. */
export type TransactionRef = string;

export type SupportedNetwork = {
  id: NetworkId;
  label: string;
  /** Human phrasing for the wait, e.g. "~2 minutes". */
  arrival: string;
  requiredConfirmations: number;
  flatFee: Money;
  minDeposit: Money;
  maxDeposit: Money;
  minWithdrawal: Money;
};

export type SupportedAsset = {
  asset: CryptoAsset;
  name: string;
  /** Minor-unit exponent used for every `Money` on this asset. */
  decimals: number;
  networks: SupportedNetwork[];
  isSimulated: true;
};

export type DepositAddress = {
  asset: CryptoAsset;
  network: NetworkId;
  accountId: string;
  /** Contains a DEMO marker by construction — it cannot receive funds. */
  address: string;
  /** Destination tag / memo where the network needs one. */
  memo?: string;
  minDeposit: Money;
  requiredConfirmations: number;
  issuedAt: string;
  isSimulated: true;
  /** Shown verbatim in the UI next to the address. */
  warning: string;
};

export type WithdrawalQuoteRejection =
  | "unsupported-asset"
  | "unsupported-network"
  | "amount-not-positive"
  | "below-minimum"
  | "below-network-fee";

export type WithdrawalQuote =
  | {
      ok: true;
      quoteRef: string;
      asset: CryptoAsset;
      network: NetworkId;
      /** What the client asked to withdraw. */
      amount: Money;
      fee: Money;
      /** `amount - fee` — what actually leaves the platform. */
      net: Money;
      estimatedArrival: string;
      requiredConfirmations: number;
      expiresAt: string;
      isSimulated: true;
    }
  | {
      ok: false;
      reason: WithdrawalQuoteRejection;
      /** Present on `below-minimum` and `below-network-fee`. */
      minimum?: Money;
      isSimulated: true;
    };

export type WithdrawalRequest = {
  quoteRef: string;
  accountId: string;
  destinationAddress: string;
  /** Destination tag / memo where the network needs one. */
  memo?: string;
  /** Caller-supplied dedupe key. Replaying it returns the first receipt. */
  idempotencyKey: string;
  /**
   * Opaque handle to a step-up challenge already verified server-side. Never a
   * code, password, or secret.
   */
  approvalRef?: string;
  /**
   * Demo hook: forces the simulated outcome. Real implementations ignore it.
   */
  demoOutcome?: "confirm" | "fail";
};

export type TxStatus = "queued" | "pending" | "confirming" | "confirmed" | "failed" | "cancelled";

export type TransactionStatus = {
  ref: TransactionRef;
  kind: "deposit" | "withdrawal";
  asset: CryptoAsset;
  network: NetworkId;
  amount: Money;
  fee?: Money;
  status: TxStatus;
  confirmations: number;
  requiredConfirmations: number;
  /** DEMO-marked placeholder — resolves on no explorer, anywhere. */
  txHash: string;
  updatedAt: string;
  failureReason?: string;
  isSimulated: true;
};

export type WithdrawalReceipt = TransactionStatus & {
  kind: "withdrawal";
  /**
   * Amount reaching the destination, i.e. `amount` minus `fee`. Kept distinct
   * because `amount` used to hold the NET here and the GROSS on a deposit, so
   * one field name meant two different things across the union.
   */
  net: Money;
  quoteRef: string;
  destinationAddress: string;
  acceptedAt: string;
  /** Shown verbatim in the UI on the confirmation screen. */
  warning: string;
};

export type PaymentWebhookEvent = {
  id: string;
  type: "deposit.detected" | "deposit.confirmed" | "withdrawal.broadcast" | "withdrawal.confirmed" | "withdrawal.failed";
  ref: TransactionRef;
  occurredAt: string;
};

export type WebhookVerification =
  | { valid: true; event: PaymentWebhookEvent; isSimulated: true }
  | { valid: false; reason: "bad-signature" | "malformed-payload"; isSimulated: true };

/** Who is asking. Every user-scoped call carries one; a guard needs a subject. */
export type Principal = { userId: string };

export interface PaymentProvider {
  /** The full funding rail catalogue, with per-network limits in minor units. */
  getSupportedAssets(): Promise<SupportedAsset[]>;
  /**
   * Deposit address for one account on one network. Stable for the same
   * inputs. Throws on an unsupported asset/network pair.
   */
  generateDepositAddress(
    principal: Principal,
    asset: CryptoAsset,
    network: NetworkId,
    accountId: string,
  ): Promise<DepositAddress>;
  /**
   * Price a withdrawal before it is submitted. Returns a rejection rather than
   * throwing, so the UI can explain the reason inline.
   */
  quoteWithdrawal(
    principal: Principal,
    accountId: string,
    asset: CryptoAsset,
    network: NetworkId,
    amountMinor: bigint,
  ): Promise<WithdrawalQuote>;
  /**
   * Submit against a quote. Idempotent on `idempotencyKey`. Throws if the
   * quote is unknown — quotes are single-use handles, not client-supplied data.
   */
  submitWithdrawal(principal: Principal, req: WithdrawalRequest): Promise<WithdrawalReceipt>;
  /** Cancel a withdrawal that has not left custody. */
  cancelWithdrawal(principal: Principal, ref: TransactionRef, idempotencyKey: string): Promise<TransactionStatus>;
  /**
   * Funding history for one account, newest first. Keyset-paged: this list grows
   * without bound and the funding-history route had no interface to call.
   */
  listTransactions(
    principal: Principal,
    accountId: string,
    filter?: { limit?: number; cursor?: string },
  ): Promise<Page<TransactionStatus>>;
  /**
   * PURE READ. It previously incremented poll count on every call, so React
   * StrictMode's double-invoke, an SSR-then-client pair, or two concurrent
   * pollers each advanced the transaction. Progress is driven by
   * `applyWebhookEvent` (or `advance()` on the mock), never by observing.
   */
  getTransactionStatus(principal: Principal, ref: TransactionRef): Promise<TransactionStatus>;
  /**
   * Verify an inbound webhook. The signing secret is held by the provider and
   * referenced by `secretRef` — it is never passed through this call.
   */
  verifyWebhook(payload: string, signature: string): Promise<WebhookVerification>;
  /**
   * Apply a verified webhook. This is the real implementation's PRIMARY
   * state-transition path; without it, `verifyWebhook` returned an event that
   * nothing could consume and polling was the only route.
   */
  applyWebhookEvent(event: PaymentWebhookEvent): Promise<TransactionStatus>;
}

export type MockPaymentOptions = {
  /** Opaque vault handle for the webhook signing secret. Never the secret. */
  webhookSecretRef?: string;
  /** Fixed clock origin. No `Date.now()` — server and client must agree. */
  epochMs?: number;
};

export type MockPaymentProvider = PaymentProvider & {
  /** Seed an inbound deposit so its confirmation progress can be demoed. */
  simulateDeposit(asset: CryptoAsset, network: NetworkId, accountId: string, amountMinor: bigint): Promise<TransactionStatus>;
  /** Drop all in-memory quotes and transactions (demo reset). */
  reset(): void;
};

/** 2026-08-26T09:00:00Z — a constant, so renders are reproducible. */
const DEMO_EPOCH = Date.UTC(2026, 7, 26, 9, 0, 0);

const hash = (s: string) =>
  [...s]
    .reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
    .toString(16)
    .padStart(8, "0");

const asMoney = (minor: bigint, asset: CryptoAsset, decimals: number): Money => money(minor, asset, decimals);

/**
 * Deterministic placeholder signature. A real provider computes an HMAC-SHA256
 * over the raw body with the vault secret; this is a demo digest so the verify
 * branch is exercisable end to end.
 */
export const mockWebhookSignature = (payload: string, secretRef: string) => `demo-v1=${hash(`${secretRef}.${payload}`)}`;

const WEBHOOK_EVENT_SCHEMA = z.object({
  id: z.string().min(1).optional(),
  type: z.enum([
    "deposit.detected",
    "deposit.confirmed",
    "withdrawal.broadcast",
    "withdrawal.confirmed",
    "withdrawal.failed",
  ]),
  ref: z.string().min(1),
  occurredAt: z.string().min(1).optional(),
});

/**
 * Compares in time independent of where the first difference falls. `!==` on a
 * signature leaks its prefix through timing.
 */
function timingSafeEqualString(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  // Hash both to a fixed width first, so differing LENGTHS do not short-circuit.
  const ah = createHash("sha256").update(ab).digest();
  const bh = createHash("sha256").update(bb).digest();
  return timingSafeEqual(ah, bh);
}

type TxState = { record: TransactionStatus; polls: number; outcome: "confirm" | "fail"; accountId?: string };

export function createMockPaymentProvider(opts: MockPaymentOptions = {}): MockPaymentProvider {
  const { webhookSecretRef = "vault://demo/payment-webhook", epochMs = DEMO_EPOCH } = opts;
  const quotes = new Map<string, Extract<WithdrawalQuote, { ok: true }>>();
  /** Quote -> account it was issued for, so a quote cannot be re-pointed. */
  const quoteAccounts = new Map<string, string>();
  /** Never reset. A ref derived from map size recurred after a delete. */
  let quoteSeq = 0;
  const txs = new Map<TransactionRef, TxState>();
  const receipts = new Map<string, { receipt: WithdrawalReceipt; requestFingerprint: string }>();
  let ticks = 0;

  /** Monotonic fake clock: every mutation moves it 30s. Deterministic. */
  const now = () => new Date(epochMs + ticks++ * 30_000).toISOString();

  const rail = (asset: CryptoAsset, network: NetworkId) => {
    const a = assetById(asset);
    const n = a?.networks.find((x) => x.id === network);
    return a && n ? { a, n } : undefined;
  };

  const derive = (record: TxState): TransactionStatus => {
    const { record: tx, polls } = record;
    if (record.outcome === "fail" && polls > 0)
      return { ...tx, status: "failed", confirmations: 0, failureReason: "Simulated: broadcast rejected by the network." };
    const confirmations = Math.min(polls, tx.requiredConfirmations);
    const status: TxStatus =
      polls === 0
        ? tx.kind === "withdrawal"
          ? "queued"
          : "pending"
        : confirmations < tx.requiredConfirmations
          ? "confirming"
          : "confirmed";
    return { ...tx, status, confirmations };
  };

  return {
    async getSupportedAssets() {
      return ASSETS.map((a) => ({
        asset: a.id,
        name: a.name,
        decimals: a.decimals,
        isSimulated: true as const,
        networks: a.networks.map((n) => ({
          id: n.id,
          label: n.label,
          arrival: n.arrival,
          requiredConfirmations: n.confirmations,
          flatFee: asMoney(n.feeFlatMinor, a.id, a.decimals),
          minDeposit: asMoney(n.minDepositMinor, a.id, a.decimals),
          maxDeposit: asMoney(n.maxDepositMinor, a.id, a.decimals),
          minWithdrawal: asMoney(n.minWithdrawalMinor, a.id, a.decimals),
        })),
      }));
    },

    async generateDepositAddress(_principal, asset, network, accountId) {
      const found = rail(asset, network);
      if (!found) throw paymentError("unknown_network", `${asset} is not supported on ${network}`);
      if (!accountId) throw paymentError("unknown_asset", "accountId is required");
      const { a, n } = found;
      // Account-scoped seed; the network string stays exact so the DEMO prefix holds.
      const address = demoAddress(`${asset}|${accountId}`, network);
      // Guard, not decoration: a placeholder that stopped looking fake is a hazard.
      if (!/demo/i.test(address)) throw paymentError("unknown_asset", "refusing to serve an unmarked address");
      return {
        asset,
        network,
        accountId,
        address,
        minDeposit: asMoney(n.minDepositMinor, a.id, a.decimals),
        requiredConfirmations: n.confirmations,
        issuedAt: now(),
        isSimulated: true,
        warning: "Simulated address. Sending real funds here loses them permanently.",
      };
    },

    async quoteWithdrawal(_principal, accountId, asset, network, amountMinor) {
      const a = assetById(asset);
      if (!a) return { ok: false, reason: "unsupported-asset", isSimulated: true };
      const n = a.networks.find((x) => x.id === network);
      if (!n) return { ok: false, reason: "unsupported-network", isSimulated: true };
      if (amountMinor <= BigInt(0)) return { ok: false, reason: "amount-not-positive", isSimulated: true };

      const min = n.minWithdrawalMinor;
      if (amountMinor < min)
        return { ok: false, reason: "below-minimum", minimum: asMoney(min, asset, a.decimals), isSimulated: true };

      const fee = n.feeFlatMinor;
      if (amountMinor <= fee)
        return { ok: false, reason: "below-network-fee", minimum: asMoney(fee, asset, a.decimals), isSimulated: true };

      const quote: Extract<WithdrawalQuote, { ok: true }> = {
        ok: true,
        // Monotonic, never derived from map size: deleting a quote returned the map
        // to its earlier size, so identical parameters later regenerated the
        // identical ref and a handle was not unique over its lifetime.
        quoteRef: `qt-demo-${(++quoteSeq).toString(36)}-${hash(`${asset}${network}${amountMinor.toString()}`)}`,
        asset,
        network,
        amount: asMoney(amountMinor, asset, a.decimals),
        fee: asMoney(fee, asset, a.decimals),
        net: asMoney(amountMinor - fee, asset, a.decimals),
        estimatedArrival: n.arrival,
        requiredConfirmations: n.confirmations,
        expiresAt: new Date(epochMs + ticks * 30_000 + 90_000).toISOString(),
        isSimulated: true,
      };
      // Bound to the account at quote time so submitWithdrawal cannot re-point it.
      quoteAccounts.set(quote.quoteRef, accountId);
      quotes.set(quote.quoteRef, quote);
      return quote;
    },

    async submitWithdrawal(principal, req) {
      // Fingerprint the WHOLE canonicalised request. Keying on idempotencyKey
      // alone meant a client reusing a key with a changed destination got a
      // success receipt for a withdrawal to the OLD address.
      const fingerprint = hash(
        JSON.stringify([principal.userId, req.accountId, req.quoteRef, req.destinationAddress, req.demoOutcome ?? ""]),
      );
      const replay = receipts.get(req.idempotencyKey);
      if (replay) {
        if (replay.requestFingerprint !== fingerprint) {
          throw paymentError(
            "idempotency_conflict",
            "That idempotency key was already used with a different request body.",
          );
        }
        return replay.receipt;
      }

      const quote = quotes.get(req.quoteRef);
      if (!quote) throw paymentError("unknown_quote", `unknown quote ${req.quoteRef}`);
      // expiresAt was computed and never read; the thrown message claimed a
      // check that did not exist.
      if (Date.parse(quote.expiresAt) <= Date.parse(now())) {
        quotes.delete(req.quoteRef);
        throw paymentError("quote_expired", `quote ${req.quoteRef} has expired`);
      }
      if (quoteAccounts.get(req.quoteRef) !== req.accountId) {
        throw paymentError("unknown_quote", "that quote was issued for a different account");
      }
      if (!req.destinationAddress?.trim()) throw paymentError("unknown_quote", "destinationAddress is required");
      if (!req.accountId) throw paymentError("unknown_quote", "accountId is required");

      const at = now();
      const ref: TransactionRef = `wd-demo-${hash(req.idempotencyKey)}`;
      const receipt: WithdrawalReceipt = {
        ref,
        kind: "withdrawal",
        asset: quote.asset,
        network: quote.network,
        // Gross and net are distinct fields. `amount` previously held the NET
        // here and the GROSS on a deposit, so one field name meant two things.
        amount: quote.amount,
        net: quote.net,
        fee: quote.fee,
        status: "queued",
        confirmations: 0,
        requiredConfirmations: quote.requiredConfirmations,
        txHash: `0xDEMO${hash(ref)}${hash(req.quoteRef)}`,
        updatedAt: at,
        quoteRef: req.quoteRef,
        destinationAddress: req.destinationAddress,
        acceptedAt: at,
        isSimulated: true,
        warning: "Simulated withdrawal. No funds moved and nothing was broadcast.",
      };
      quotes.delete(req.quoteRef); // single use, like a real quote handle
      quoteAccounts.delete(req.quoteRef);
      txs.set(ref, { record: receipt, polls: 0, outcome: req.demoOutcome ?? "confirm", accountId: req.accountId });
      receipts.set(req.idempotencyKey, { receipt, requestFingerprint: fingerprint });
      return receipt;
    },

    async getTransactionStatus(_principal, ref) {
      const state = txs.get(ref);
      if (!state) throw paymentError("unknown_transaction", `unknown transaction ${ref}`);
      // Pure. Progress comes from applyWebhookEvent or advance(), never from
      // being observed -- two concurrent pollers used to each move it forward.
      return Object.freeze({ ...state.record });
    },

    async listTransactions(_principal, accountId, filter) {
      const rows = [...txs.values()]
        .filter((t) => t.accountId === accountId)
        .map((t) => ({ ...t.record, at: t.record.updatedAt, id: t.record.ref }))
        .sort((a, b) => (a.at === b.at ? b.id.localeCompare(a.id) : b.at.localeCompare(a.at)));
      return paginate(rows, filter?.limit ?? 25, filter?.cursor);
    },

    async cancelWithdrawal(_principal, ref, _idempotencyKey) {
      const state = txs.get(ref);
      if (!state) throw paymentError("unknown_transaction", `unknown transaction ${ref}`);
      if (state.record.status !== "queued") {
        throw paymentError("not_cancellable", `a ${state.record.status} withdrawal has left custody`);
      }
      state.record = { ...state.record, status: "cancelled", updatedAt: now() };
      return Object.freeze({ ...state.record });
    },

    async applyWebhookEvent(event) {
      const state = txs.get(event.ref);
      if (!state) throw paymentError("unknown_transaction", `unknown transaction ${event.ref}`);
      // THE state-transition path. Previously verifyWebhook returned an event
      // that nothing could consume.
      state.polls += 1;
      state.record = { ...derive(state), updatedAt: now() };
      return Object.freeze({ ...state.record });
    },

    async simulateDeposit(asset, network, accountId, amountMinor) {
      const found = rail(asset, network);
      if (!found) throw paymentError("unknown_network", `${asset} is not supported on ${network}`);
      const { a, n } = found;
      const ref: TransactionRef = `dp-demo-${hash(`${asset}${network}${accountId}${amountMinor.toString()}${txs.size}`)}`;
      const record: TransactionStatus = {
        ref,
        kind: "deposit",
        asset,
        network,
        amount: asMoney(amountMinor, asset, a.decimals),
        status: "pending",
        confirmations: 0,
        requiredConfirmations: n.confirmations,
        txHash: `0xDEMO${hash(ref)}${hash(accountId)}`,
        updatedAt: now(),
        isSimulated: true,
      };
      txs.set(ref, { record, polls: 0, outcome: "confirm" });
      return record;
    },

    async verifyWebhook(payload, signature) {
      // Length-independent comparison even in the mock: a demo that models the
      // timing-unsafe version is the one that gets copied into production.
      if (!timingSafeEqualString(signature, mockWebhookSignature(payload, webhookSecretRef))) {
        return { valid: false, reason: "bad-signature", isSimulated: true };
      }
      let raw: unknown;
      try {
        raw = JSON.parse(payload);
      } catch {
        return { valid: false, reason: "malformed-payload", isSimulated: true };
      }
      // PARSE, do not cast. The previous form asserted untrusted JSON straight
      // into the event type after a truthiness check, so {"type":"anything",
      // "ref":123} came back as valid with `type` outside its own union and
      // every downstream switch falling through silently. This is the one
      // method whose entire job is to police untrusted input.
      const result = WEBHOOK_EVENT_SCHEMA.safeParse(raw);
      if (!result.success) return { valid: false, reason: "malformed-payload", isSimulated: true };
      const parsed = result.data;
      return {
        valid: true,
        isSimulated: true,
        event: {
          id: parsed.id ?? `evt-demo-${hash(payload)}`,
          type: parsed.type,
          ref: parsed.ref as TransactionRef,
          occurredAt: parsed.occurredAt ?? now(),
        },
      };
    },

    reset() {
      quotes.clear();
      txs.clear();
      receipts.clear();
      ticks = 0;
    },
  };
}

/** Default demo instance. */
export const mockPaymentProvider: MockPaymentProvider = createMockPaymentProvider();
