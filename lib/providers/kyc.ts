/**
 * KYC / identity verification, behind one interface.
 *
 * A REAL implementation (Sumsub, Onfido, Persona, Veriff, or a manual review
 * desk) has to differ in these ways:
 *  - `submitCase` POSTs the applicant to the vendor and persists only the
 *    returned case id. PII is written through, never logged, never cached in
 *    a client-reachable store.
 *  - `uploadDocument` never receives bytes. The browser PUTs the file to a
 *    short-lived pre-signed URL; we hold an opaque `storageRef` only. Document
 *    numbers stay at the vendor.
 *  - Decisions arrive on a signed webhook. `pollDecision` degrades to a
 *    reconciliation fallback on exponential backoff, not the primary path.
 *  - Status is authoritative on the vendor side. Our copy is a cache and must
 *    be re-read (or the webhook-written row re-read) before any server-side
 *    KYC gate decision — the gate is a server guard, never a UI state.
 *  - `demoScenario` is ignored entirely; outcomes come from the vendor.
 *
 * Everything this module returns is simulated and says so in its type.
 */

/** Opaque case handle. Format is the provider's business — never parse it. */
import { kycError } from "./errors";
export type KycCaseId = string;

/**
 * Vocabulary matches the UI's existing verification tokens so no mapping layer
 * is needed (`lib/demo/state.tsx`).
 */
export type KycStatus = "submitted" | "in-review" | "action-required" | "approved" | "rejected";

/** Which branch the mock plays out. Demo-only; a real provider decides. */
export type KycScenario = "approve" | "reject" | "request-more-info";

export type KycDocumentKind =
  | "passport"
  | "national-id"
  | "drivers-licence"
  | "proof-of-address"
  | "selfie";

export type KycRejectionCode =
  | "identity-mismatch"
  | "document-unreadable"
  | "document-expired"
  | "restricted-jurisdiction"
  | "duplicate-application";

export type KycAddress = {
  line1: string;
  line2?: string;
  city: string;
  postcode: string;
  /** ISO 3166-1 alpha-2, uppercase. */
  countryCode: string;
};

export type KycSubmitPayload = {
  firstName: string;
  lastName: string;
  /** ISO date, `YYYY-MM-DD`. */
  dateOfBirth: string;
  /** ISO 3166-1 alpha-2, uppercase. */
  countryCode: string;
  email: string;
  phone?: string;
  address: KycAddress;
  /**
   * Opaque handle to a tax identifier held in the secrets/PII vault. The raw
   * number never crosses this boundary.
   */
  taxIdRef?: string;
  /**
   * Demo hook: scripts which branch the mock will take. Real implementations
   * ignore this field.
   */
  demoScenario?: KycScenario;
};

export type KycDocumentUpload = {
  kind: KycDocumentKind;
  /** Opaque handle to already-uploaded bytes. The provider never gets the file. */
  storageRef: string;
  filename?: string;
  mimeType: "image/jpeg" | "image/png" | "application/pdf";
  sizeBytes: number;
};

export type KycDocumentRecord = KycDocumentUpload & {
  id: string;
  caseId: KycCaseId;
  receivedAt: string;
  accepted: boolean;
  rejectionReason?: string;
  isSimulated: true;
};

/** One thing the applicant still has to provide before review can finish. */
export type KycRequirement = {
  id: string;
  label: string;
  reason: string;
  /** The upload that satisfies it, when the requirement is a document. */
  documentKind?: KycDocumentKind;
};

export type KycCase = {
  id: KycCaseId;
  userId: string;
  status: KycStatus;
  submittedAt: string;
  updatedAt: string;
  /** Empty unless `status === "action-required"`. */
  outstanding: KycRequirement[];
  documents: KycDocumentRecord[];
  decision?: KycDecision;
  isSimulated: true;
};

export type KycDecision =
  | { outcome: "pending"; /** Mock only; real providers cannot promise this. */ pollsRemaining: number; isSimulated: true }
  | { outcome: "approved"; decidedAt: string; riskLevel: "low" | "medium" | "high"; reviewerNote?: string; isSimulated: true }
  | { outcome: "rejected"; decidedAt: string; reasonCode: KycRejectionCode; appealable: boolean; reviewerNote?: string; isSimulated: true }
  | { outcome: "action-required"; requestedAt: string; outstanding: KycRequirement[]; isSimulated: true };

/** Who is asking. A guard needs a subject. */
export type Principal = { userId: string };

export interface KycProvider {
  /**
   * Open a verification case. Rejects on malformed input — this is a trust
   * boundary. Idempotent per user in the mock; real providers usually mint a
   * new case per call, so callers must not submit twice on a retry.
   */
  submitCase(userId: string, payload: KycSubmitPayload): Promise<KycCase>;
  /** Current cached case state. Throws if the case is unknown. */
  getStatus(principal: Principal, caseId: KycCaseId): Promise<KycCase>;
  /**
   * Attach an already-uploaded document to a case. Satisfying an outstanding
   * requirement clears it and returns the case to review.
   */
  uploadDocument(principal: Principal, caseId: KycCaseId, doc: KycDocumentUpload): Promise<KycDocumentRecord>;
  /** Advance/read the decision. Terminal decisions are stable across calls. */
  pollDecision(principal: Principal, caseId: KycCaseId): Promise<KycDecision>;
}

export type MockKycOptions = {
  /** Branch used when a payload carries no `demoScenario`. */
  scenario?: KycScenario;
  /** Polls spent "in review" before a decision lands. Default 2. */
  reviewPolls?: number;
  /** Fixed clock origin. No `Date.now()` — server and client must agree. */
  epochMs?: number;
};

export type MockKycProvider = KycProvider & {
  /** Drop all in-memory cases (demo reset). */
  reset(): void;
};

/** 2026-08-26T09:00:00Z — a constant, so renders are reproducible. */
const DEMO_EPOCH = Date.UTC(2026, 7, 26, 9, 0, 0);

const hash = (s: string) =>
  [...s]
    .reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
    .toString(16)
    .padStart(8, "0");

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/png", "application/pdf"];

const MORE_INFO: KycRequirement[] = [
  {
    id: "req-address",
    label: "Proof of address",
    reason: "The utility bill supplied is older than 90 days.",
    documentKind: "proof-of-address",
  },
  {
    id: "req-selfie",
    label: "Liveness selfie",
    reason: "The submitted selfie did not match the document photo with enough confidence.",
    documentKind: "selfie",
  },
];

type CaseState = {
  record: KycCase;
  scenario: KycScenario;
  polls: number;
  /** True once the applicant has answered a request-more-info round. */
  cleared: boolean;
};

/**
 * Scriptable mock. Outcomes come from an explicit scenario, never chance, so a
 * demo can walk approve / reject / request-more-info on demand and the same
 * inputs always produce the same output.
 */
export function createMockKycProvider(opts: MockKycOptions = {}): MockKycProvider {
  const { scenario: fallback = "approve", reviewPolls = 2, epochMs = DEMO_EPOCH } = opts;
  const cases = new Map<KycCaseId, CaseState>();
  let ticks = 0;

  /** Monotonic fake clock: every mutation moves it 30s. Deterministic. */
  const now = () => new Date(epochMs + ticks++ * 30_000).toISOString();

  /**
   * Case ids are enumerable (`kyc-demo-${hash(userId)}` off a 32-bit
   * non-cryptographic hash), so an unscoped read handed a full case -- name,
   * DOB, address, email -- to anyone holding one. Ownership is checked here,
   * once, rather than at each call site.
   */
  const get = (principal: Principal, caseId: KycCaseId): CaseState => {
    const state = cases.get(caseId);
    if (!state) throw kycError("unknown_case", `unknown case ${caseId}`);
    if (state.record.userId !== principal.userId) {
      throw kycError("not_authorised", "that case belongs to another user");
    }
    return state;
  };

  /** Reads return a frozen copy: consumers previously held the live object, so
   *  a mutation changed it in place without a new reference and no re-render. */
  const frozen = <T extends object>(value: T): T => Object.freeze({ ...value });

  return {
    async submitCase(userId, payload) {
      if (!userId) throw kycError("invalid_document", "userId is required");
      if (!payload.firstName?.trim() || !payload.lastName?.trim())
        throw kycError("invalid_document", "firstName and lastName are required");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.dateOfBirth))
        throw kycError("invalid_document", "dateOfBirth must be YYYY-MM-DD");
      if (!/^[A-Z]{2}$/.test(payload.countryCode))
        throw kycError("invalid_document", "countryCode must be ISO 3166-1 alpha-2");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email))
        throw kycError("invalid_document", "email is not well formed");

      const id: KycCaseId = `kyc-demo-${hash(userId)}`;
      const at = now();
      const state: CaseState = {
        scenario: payload.demoScenario ?? fallback,
        polls: 0,
        cleared: false,
        record: {
          id,
          userId,
          status: "submitted",
          submittedAt: at,
          updatedAt: at,
          outstanding: [],
          documents: [],
          isSimulated: true,
        },
      };
      cases.set(id, state);
      return state.record;
    },

    async getStatus(principal, caseId) {
      return frozen(get(principal, caseId).record);
    },

    async uploadDocument(principal, caseId, doc) {
      const state = get(principal, caseId);
      const at = now();
      const tooBig = doc.sizeBytes > MAX_DOC_BYTES;
      const badType = !ALLOWED_MIME.includes(doc.mimeType);
      const empty = !doc.storageRef || doc.sizeBytes <= 0;
      const accepted = !tooBig && !badType && !empty;

      const record: KycDocumentRecord = {
        ...doc,
        id: `doc-demo-${hash(caseId + doc.kind + doc.storageRef)}`,
        caseId,
        receivedAt: at,
        accepted,
        rejectionReason: empty
          ? "Document is empty or the storage reference is missing."
          : tooBig
            ? "Document exceeds the 10 MB limit."
            : badType
              ? "Only JPEG, PNG or PDF are accepted."
              : undefined,
        isSimulated: true,
      };

      // Dedupe on the derived id. The id is a pure function of
      // (caseId, kind, storageRef) but the write was an unconditional append, so
      // a retry, a double-click or a StrictMode double-effect left two entries
      // with the SAME id -- colliding React keys and double-counting the
      // requirement tally.
      const existing = state.record.documents.findIndex((d) => d.id === record.id);
      state.record.documents =
        existing >= 0
          ? state.record.documents.map((d, i) => (i === existing ? record : d))
          : [...state.record.documents, record];
      state.record.updatedAt = at;

      if (accepted && state.record.status === "action-required") {
        state.record.outstanding = state.record.outstanding.filter((r) => r.documentKind !== doc.kind);
        if (state.record.outstanding.length === 0) {
          // Requirements answered — back into review, and the next decision approves.
          state.cleared = true;
          state.polls = 0;
          state.record.status = "in-review";
          state.record.decision = undefined;
        }
      }
      return Object.freeze({ ...record });
    },

    async pollDecision(principal, caseId) {
      const state = get(principal, caseId);
      const done = state.record.decision;
      if (done && done.outcome !== "pending") return done;

      state.polls += 1;
      const at = now();
      state.record.updatedAt = at;

      if (state.polls < reviewPolls) {
        state.record.status = "in-review";
        const pending: KycDecision = {
          outcome: "pending",
          pollsRemaining: reviewPolls - state.polls,
          isSimulated: true,
        };
        state.record.decision = pending;
        return pending;
      }

      const branch = state.cleared ? "approve" : state.scenario;
      const decision: KycDecision =
        branch === "reject"
          ? {
              outcome: "rejected",
              decidedAt: at,
              reasonCode: "identity-mismatch",
              appealable: true,
              reviewerNote: "Simulated: name on the document did not match the application.",
              isSimulated: true,
            }
          : branch === "request-more-info"
            ? { outcome: "action-required", requestedAt: at, outstanding: MORE_INFO, isSimulated: true }
            : { outcome: "approved", decidedAt: at, riskLevel: "low", isSimulated: true };

      state.record.decision = decision;
      state.record.status =
        decision.outcome === "approved" ? "approved" : decision.outcome === "rejected" ? "rejected" : "action-required";
      state.record.outstanding = decision.outcome === "action-required" ? decision.outstanding : [];
      return decision;
    },

    reset() {
      cases.clear();
      ticks = 0;
    },
  };
}

/** Default demo instance — approves after two polls. */
export const mockKycProvider: MockKycProvider = createMockKycProvider();
