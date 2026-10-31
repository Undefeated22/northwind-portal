/**
 * One error shape for the whole provider layer.
 *
 * Callers previously could not branch on a failure, localise it, or tell
 * "market closed, retry later" from "unknown position, this is a bug" without
 * matching on prose. Only TradingPlatformProvider modelled errors properly; the
 * rest threw bare `Error("broker: ...")`.
 */
export class ProviderError<Code extends string = string> extends Error {
  readonly provider: string;
  readonly code: Code;
  /** Whether the same call could plausibly succeed later, unchanged. */
  readonly retryable: boolean;

  constructor(provider: string, code: Code, message: string, opts: { retryable?: boolean } = {}) {
    super(message);
    this.name = "ProviderError";
    this.provider = provider;
    this.code = code;
    this.retryable = opts.retryable ?? false;
  }
}

export type BrokerErrorCode =
  | "unknown_account"
  | "unknown_instrument"
  | "unknown_order"
  | "unknown_position"
  | "insufficient_margin"
  | "market_closed"
  | "volume_out_of_range"
  | "order_not_cancellable"
  | "unsupported_leverage"
  | "not_authorised";

export type KycErrorCode = "unknown_case" | "case_already_open" | "invalid_document" | "not_authorised";

export type PaymentErrorCode =
  | "unknown_asset"
  | "unknown_network"
  | "unknown_transaction"
  | "unknown_quote"
  | "quote_expired"
  | "below_minimum"
  | "below_network_fee"
  | "idempotency_conflict"
  | "not_cancellable"
  | "not_authorised";

export type ResearchErrorCode = "unknown_symbol" | "not_entitled" | "not_authorised";
export type MarketDataErrorCode = "unknown_symbol" | "unsupported_timeframe" | "feed_unavailable";
export type NotificationErrorCode = "unknown_notification" | "not_authorised";

export const brokerError = (code: BrokerErrorCode, message: string, retryable = false) =>
  new ProviderError<BrokerErrorCode>("broker", code, message, { retryable });
export const kycError = (code: KycErrorCode, message: string) =>
  new ProviderError<KycErrorCode>("kyc", code, message);
export const paymentError = (code: PaymentErrorCode, message: string) =>
  new ProviderError<PaymentErrorCode>("payment", code, message);
export const researchError = (code: ResearchErrorCode, message: string) =>
  new ProviderError<ResearchErrorCode>("research", code, message);
export const marketDataError = (code: MarketDataErrorCode, message: string) =>
  new ProviderError<MarketDataErrorCode>("market-data", code, message);
export const notificationError = (code: NotificationErrorCode, message: string) =>
  new ProviderError<NotificationErrorCode>("notification", code, message);
