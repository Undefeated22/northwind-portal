/**
 * TradingPlatformProvider - brokers short-lived, single-account sessions against a
 * trading platform (MT4/MT5) and hands back embed URLs for the tools that ride on
 * top of it.
 *
 * SECURITY, and the reason this interface looks the way it does:
 * a raw platform password is never accepted, stored, logged, proxied, or returned
 * by anything here. The only credential shape the interface admits is `SecretRef`,
 * an opaque handle to a secret held elsewhere; `secretRef()` is the sole way to
 * construct one and it validates the handle's shape, so a password cannot be
 * laundered into the type at a call site. Nothing in this module reads the secret
 * behind a ref, and no error message ever echoes a caller-supplied credential.
 *
 * A REAL implementation differs in ways the interface leaves room for:
 *  - `credentialRef` is dereferenced inside a secret manager (Vault/KMS/SSM) on the
 *    server, used once against the platform manager API, and never materialised in
 *    a log line, a response, or a bundle.
 *  - Tokens come from a CSPRNG and only their hash is persisted, with the client
 *    fingerprint and account bound in, so a leaked row cannot mint a session and a
 *    stolen token is useless from another client.
 *  - `revokeSession` propagates to the platform vendor and to every replica, and
 *    revocation is a write to shared state, not an in-process Set.
 *  - Embed URLs are issued by the vendor per launch, honour `frame-ancestors` from
 *    our CSP, and the single-use launch code is persisted with a ~30s TTL and
 *    burned on first exchange.
 *  - Expiry is checked against the database clock, not the mock's ticking one, and
 *    an idle session is reaped server-side rather than lazily on read.
 */

/** Local marker so every returned record states, in its type, that it is fabricated. */
// marker lives in ./simulated.ts so one badge helper covers all seven providers
import { randomBytes } from "node:crypto";
import type { Simulated as Sim } from "./simulated";

// SecretRef and secretRef() live in ./secret-ref.ts so BrokerProvider and this
// provider speak the same vocabulary. They previously did not: the broker typed
// the concept as a bare string and minted `secret://mt5/...`, which could never
// pass validation here, so the handle the broker issued could never be given to
// brokerSession() -- the only method that consumes one.
export type { SecretRef } from "./secret-ref";
import { secretRef as makeSecretRef, type SecretRef } from "./secret-ref";

/**
 * A short-lived bearer token for one brokered platform session. Opaque to the
 * client, never placed in a URL, never logged in full.
 */
export type SessionToken = string & { readonly __brand: "SessionToken" };

export type PlatformKind = "MT4" | "MT5";

/** The embeddable tools, matching the `/app/tools/*` routes in `lib/nav.ts`. */
export type PlatformTool = "web-trader" | "trading-central" | "hubx" | "acuity";

export type PlatformErrorCode =
  | "invalid_secret_ref"
  | "unknown_account"
  | "credential_mismatch"
  | "unknown_session"
  | "session_revoked"
  | "session_expired"
  | "tool_not_in_scope";

/** Carries a machine-readable code. Messages never contain a credential or a token. */
export class PlatformError extends Error {
  readonly code: PlatformErrorCode;
  constructor(code: PlatformErrorCode, message: string) {
    super(message);
    this.name = "PlatformError";
    this.code = code;
  }
}

/**
 * The only constructor for a `SecretRef`. Validates shape and refuses anything
 * else, so `brokerSession` cannot be handed a raw password even by mistake.
 */
export function secretRef(handle: string): SecretRef {
  try {
    return makeSecretRef(handle);
  } catch {
    throw new PlatformError(
      "invalid_secret_ref",
      "Not a secret-store handle. Expected sref_<8-64 url-safe chars>; raw credentials are never accepted here.",
    );
  }
}

/** Hard ceiling on a brokered session. Requests above it are clamped, not rejected. */
export const MAX_SESSION_TTL_SECONDS = 300;
export const DEFAULT_SESSION_TTL_SECONDS = 120;

export type BrokerSessionRequest = {
  /** The trading account the session is scoped to. One account per token. */
  accountId: string;
  /**
   * Opaque handle to the platform credential in the secret store. Never a
   * password, a hash, or anything derived from one.
   */
  credentialRef: SecretRef;
  /** Tools this token may open. Defaults to the account's full entitlement. */
  scope?: readonly PlatformTool[];
  /** Requested lifetime in seconds, clamped to `MAX_SESSION_TTL_SECONDS`. */
  ttlSeconds?: number;
  /**
   * Client fingerprint bound into the session so a stolen token is useless
   * elsewhere. Neither field is echoed back or logged.
   */
  client?: { ip?: string; userAgent?: string };
};

export type BrokerSession = Sim & {
  token: SessionToken;
  accountId: string;
  platform: PlatformKind;
  scope: readonly PlatformTool[];
  /** ISO-8601, UTC. */
  issuedAt: string;
  expiresAt: string;
  ttlSeconds: number;
};

export type EmbedUrl = Sim & {
  tool: PlatformTool;
  /**
   * Launch URL carrying a single-use code, never the session token itself. Keeping
   * the token out of the query string keeps it out of referrers, proxy logs, and
   * browser history.
   */
  url: string;
  /** Never later than the session's own expiry. */
  expiresAt: string;
  /** `sandbox` attribute the host iframe must carry. */
  sandbox: readonly string[];
  /** `allow` attribute (Permissions Policy) for the host iframe. */
  allow: readonly string[];
};

export interface TradingPlatformProvider {
  /**
   * Exchanges an account plus a secret-store handle for a short-lived, opaque,
   * single-account token. Throws `PlatformError` on an unknown account or a
   * credential handle that is not the one registered for it.
   */
  brokerSession(request: BrokerSessionRequest): Promise<BrokerSession>;
  /**
   * Invalidates a token. Idempotent: returns `true` if a live session was ended,
   * `false` if the token was unknown, already revoked, or already expired.
   */
  revokeSession(token: SessionToken): Promise<boolean>;
  /**
   * Mints a launch URL for one tool on a live session. Throws `PlatformError` when
   * the session is unknown, revoked, expired, or the tool is outside its scope.
   */
  getEmbedUrl(tool: PlatformTool, token: SessionToken): Promise<EmbedUrl>;
}

// ---------------------------------------------------------------------------
// Mock implementation
// ---------------------------------------------------------------------------

/** A fixed instant, not `Date.now()`, so server and client renders agree. */
const MOCK_EPOCH_MS = Date.UTC(2026, 7, 27, 9, 0, 0);

/**
 * A clock reflecting ELAPSED TIME from a fixed origin, not one that advances per
 * call. The previous ticking clock added a second on every read, so a 120-second
 * session died on its 120th read no matter how little real time had passed, and
 * every session's lifetime depended on total process traffic.
 *
 * The origin is fixed so server and client renders still agree; only the delta
 * is real. Tests inject their own clock to advance time explicitly.
 */
function elapsedClock(startMs: number): () => number {
  const origin = process.hrtime.bigint();
  return () => startMs + Number((process.hrtime.bigint() - origin) / 1_000_000n);
}

/** Deterministic non-cryptographic digest. A real token generator uses a CSPRNG. */
function fingerprint(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).padStart(7, "0");
}

const ALL_TOOLS: readonly PlatformTool[] = ["web-trader", "trading-central", "hubx", "acuity"];

/**
 * Registered demo accounts. `credentialRef` is a handle, not a credential: there is
 * no password anywhere in this file, in the mock or otherwise.
 */
const ACCOUNTS: Readonly<
  Record<string, { platform: PlatformKind; credentialRef: SecretRef; entitlements: readonly PlatformTool[] }>
> = {
  "acc-1": {
    platform: "MT5",
    credentialRef: secretRef("sref_demo_core_5041882"),
    entitlements: ALL_TOOLS,
  },
  "acc-2": {
    platform: "MT5",
    credentialRef: secretRef("sref_demo_swing_5041907"),
    entitlements: ["web-trader", "acuity"],
  },
  "acc-3": {
    platform: "MT4",
    credentialRef: secretRef("sref_demo_systems_5041955"),
    entitlements: ["web-trader"],
  },
};

/** Reserved TLD: it can never resolve, so a demo URL can never hit a real venue. */
const EMBED_ORIGIN = "https://platform.demo.invalid";

export type PlatformAccountRegistration = {
  platform: PlatformKind;
  credentialRef: SecretRef;
  entitlements: readonly PlatformTool[];
};

export type MockTradingPlatformOptions = {
  /** Override the clock (epoch ms). Must stay deterministic if server-rendered. */
  clock?: () => number;
  /**
   * The accounts this vendor knows about. A real vendor is configured with the
   * accounts you actually operate; the built-in fixtures are only a default so
   * the mock is usable on its own. Supplying this is how the portal points the
   * provider at real trading accounts instead of demo ids.
   */
  accounts?: Readonly<Record<string, PlatformAccountRegistration>>;
};

type StoredSession = { session: BrokerSession; expiresAtMs: number; revoked: boolean };

export function createMockTradingPlatformProvider(
  options: MockTradingPlatformOptions = {},
): TradingPlatformProvider {
  const clock = options.clock ?? elapsedClock(MOCK_EPOCH_MS);
  const accounts = options.accounts ?? ACCOUNTS;
  const sessions = new Map<string, StoredSession>();
  let seq = 0;

  /** Resolves a token to a live session or throws with the reason. */
  const live = (token: SessionToken): StoredSession => {
    const stored = sessions.get(token);
    if (!stored) throw new PlatformError("unknown_session", "No such session.");
    if (stored.revoked) throw new PlatformError("session_revoked", "This session was revoked.");
    if (clock() >= stored.expiresAtMs) {
      throw new PlatformError("session_expired", "This session has expired; broker a new one.");
    }
    return stored;
  };

  return {
    async brokerSession(request) {
      const account = accounts[request.accountId];
      if (!account) throw new PlatformError("unknown_account", "No such trading account.");
      if (account.credentialRef !== request.credentialRef) {
        // Says nothing about the ref that was passed, and nothing about the secret.
        throw new PlatformError(
          "credential_mismatch",
          "That credential handle is not registered for this account.",
        );
      }

      const requested = request.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
      const ttlSeconds = Math.max(1, Math.min(MAX_SESSION_TTL_SECONDS, Math.floor(requested)));

      const requestedScope = request.scope?.length ? request.scope : account.entitlements;
      const scope = requestedScope.filter((t) => account.entitlements.includes(t));

      const issuedAtMs = clock();
      const expiresAtMs = issuedAtMs + ttlSeconds * 1000;
      // A CSPRNG even in the mock: the previous form was
      // `pst_${fingerprint(accountId)}_${seq}`, whose entire keyspace for an
      // account was enumerable from public data. A demo that models a guessable
      // bearer credential is the version that gets copied into production.
      seq += 1;
      const token = `pst_${randomBytes(24).toString("base64url")}` as SessionToken;

      // Evict on write so the map cannot grow without bound.


      for (const [k, v] of sessions) {


        if (v.expiresAtMs <= issuedAtMs) sessions.delete(k);


      }


      const session: BrokerSession = {
        isSimulated: true,
        token,
        accountId: request.accountId,
        platform: account.platform,
        scope,
        issuedAt: new Date(issuedAtMs).toISOString(),
        expiresAt: new Date(expiresAtMs).toISOString(),
        ttlSeconds,
      };

      sessions.set(token, { session, expiresAtMs, revoked: false });
      return session;
    },

    async revokeSession(token) {
      const stored = sessions.get(token);
      if (!stored || stored.revoked || clock() >= stored.expiresAtMs) return false;
      stored.revoked = true;
      return true;
    },

    async getEmbedUrl(tool, token) {
      const { session, expiresAtMs } = live(token);
      if (!session.scope.includes(tool)) {
        throw new PlatformError("tool_not_in_scope", `This session may not open ${tool}.`);
      }

      // Single-use launch code. The token stays server-side; a real implementation
      // persists the code with a short TTL and burns it on first exchange.
      const code = `lc_${fingerprint(`${token}:${tool}:${++seq}`)}`;

      return {
        isSimulated: true,
        tool,
        url: `${EMBED_ORIGIN}/${tool}/launch?code=${code}`,
        expiresAt: new Date(expiresAtMs).toISOString(),
        // NOT "allow-same-origin". Combined with "allow-scripts" it hands the
        // framed vendor document our origin, from which it can reach the parent
        // and strip its own sandbox attribute — the sandbox stops being one.
        // A vendor that genuinely needs same-origin must be served from its own
        // distinct origin, so the grant refers to theirs and never to ours.
        sandbox: ["allow-scripts", "allow-forms", "allow-popups"],
        allow: ["clipboard-write", "fullscreen"],
      };
    },
  };
}

/** Process-wide mock. Tests should build their own with the factory above. */
export const mockTradingPlatformProvider: TradingPlatformProvider =
  createMockTradingPlatformProvider();
