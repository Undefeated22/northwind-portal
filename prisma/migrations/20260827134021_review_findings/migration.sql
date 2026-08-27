-- CreateEnum
CREATE TYPE "VerificationTokenPurpose" AS ENUM ('EMAIL_VERIFICATION', 'PASSWORD_RESET', 'EMAIL_CHANGE', 'WITHDRAWAL_CONFIRMATION');

-- CreateEnum
CREATE TYPE "ScreeningResult" AS ENUM ('NOT_SCREENED', 'CLEAR', 'POTENTIAL_MATCH', 'CONFIRMED_MATCH');

-- CreateEnum
CREATE TYPE "TimeInForce" AS ENUM ('GTC', 'DAY', 'IOC', 'FOK');

-- CreateEnum
CREATE TYPE "WebhookOutcome" AS ENUM ('SUCCEEDED', 'RETRYABLE_FAILURE', 'PERMANENT_FAILURE');

-- CreateEnum
CREATE TYPE "ConsentAction" AS ENUM ('GRANTED', 'REVOKED');

-- AlterEnum
BEGIN;
CREATE TYPE "CompetitionStatus_new" AS ENUM ('DRAFT', 'UPCOMING', 'LIVE', 'ENDED', 'SETTLED', 'CANCELLED');
ALTER TABLE "public"."Competition" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Competition" ALTER COLUMN "status" TYPE "CompetitionStatus_new" USING ("status"::text::"CompetitionStatus_new");
ALTER TYPE "CompetitionStatus" RENAME TO "CompetitionStatus_old";
ALTER TYPE "CompetitionStatus_new" RENAME TO "CompetitionStatus";
DROP TYPE "public"."CompetitionStatus_old";
ALTER TABLE "Competition" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "KycCaseStatus" ADD VALUE 'EXPIRED';
ALTER TYPE "KycCaseStatus" ADD VALUE 'SUPERSEDED';

-- AlterEnum
ALTER TYPE "KycLevel" ADD VALUE 'ENHANCED';

-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('ACCEPTED', 'WORKING', 'PARTIALLY_FILLED', 'FILLED', 'CANCELLED', 'REJECTED', 'EXPIRED');
ALTER TABLE "public"."Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus_new" USING ("status"::text::"OrderStatus_new");
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'ACCEPTED';
COMMIT;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SecurityEventKind" ADD VALUE 'WITHDRAWAL_ADDRESS_ADDED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'WITHDRAWAL_ADDRESS_USED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'EMAIL_CHANGED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'PHONE_CHANGED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'ACCOUNT_LOCKED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'ACCOUNT_UNLOCKED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'MFA_CHALLENGE_FAILED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'API_KEY_CREATED';
ALTER TYPE "SecurityEventKind" ADD VALUE 'API_KEY_REVOKED';

-- DropIndex
DROP INDEX "KycCase_userId_key";

-- DropIndex
DROP INDEX "MarketAnalysis_symbol_publishedAt_idx";

-- DropIndex
DROP INDEX "ThirdPartyConsent_integrationId_userId_termsVersion_key";

-- DropIndex
DROP INDEX "ThirdPartyConsent_userId_revokedAt_idx";

-- DropIndex
DROP INDEX "WebhookEvent_processedAt_idx";

-- AlterTable
ALTER TABLE "Competition" ADD COLUMN     "cancellationReason" TEXT;

-- AlterTable
ALTER TABLE "KycCase" ADD COLUMN     "cycle" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "isPep" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "nextReviewDueAt" TIMESTAMP(3),
ADD COLUMN     "riskRating" INTEGER,
ADD COLUMN     "sanctionsResult" "ScreeningResult" NOT NULL DEFAULT 'NOT_SCREENED',
ADD COLUMN     "screenedAt" TIMESTAMP(3),
ADD COLUMN     "supersededById" TEXT;

-- AlterTable
ALTER TABLE "KycProviderCheckResult" ADD COLUMN     "retainUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "KycStep" ADD COLUMN     "retainUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MarketAnalysis" DROP COLUMN "priceScale",
DROP COLUMN "symbol",
ADD COLUMN     "instrumentId" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "timeInForce" "TimeInForce" NOT NULL DEFAULT 'GTC',
ALTER COLUMN "status" SET DEFAULT 'ACCEPTED';

-- AlterTable
ALTER TABLE "PointsEntry" ALTER COLUMN "delta" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "ThirdPartyConsent" DROP COLUMN "revokedAt",
DROP COLUMN "updatedAt",
ADD COLUMN     "action" "ConsentAction" NOT NULL DEFAULT 'GRANTED';

-- AlterTable
ALTER TABLE "WebhookEvent" DROP COLUMN "error",
DROP COLUMN "processedAt",
ADD COLUMN     "retainUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Withdrawal" DROP COLUMN "creditedAt",
ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedByUserId" TEXT,
ADD COLUMN     "secondApprovedAt" TIMESTAMP(3),
ADD COLUMN     "secondApproverUserId" TEXT,
ADD COLUMN     "sentAt" TIMESTAMP(3),
ADD COLUMN     "settledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "purpose" "VerificationTokenPurpose" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "ip" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecoveryCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointsPolicy" (
    "id" TEXT NOT NULL,
    "pointsPerMinorNumerator" BIGINT NOT NULL,
    "pointsPerMinorDenominator" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "effectiveTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointsPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookAttempt" (
    "id" TEXT NOT NULL,
    "attemptNo" INTEGER NOT NULL,
    "outcome" "WebhookOutcome" NOT NULL,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "eventId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalDocument" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "bodyKey" TEXT,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "retiredAt" TIMESTAMP(3),
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LegalDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalAcceptance" (
    "id" TEXT NOT NULL,
    "action" "ConsentAction" NOT NULL DEFAULT 'GRANTED',
    "version" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "userAgent" TEXT,
    "documentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegalAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_tokenHash_key" ON "VerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "VerificationToken_userId_purpose_idx" ON "VerificationToken"("userId", "purpose");

-- CreateIndex
CREATE INDEX "VerificationToken_expiresAt_idx" ON "VerificationToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");

-- CreateIndex
CREATE INDEX "RecoveryCode_userId_usedAt_idx" ON "RecoveryCode"("userId", "usedAt");

-- CreateIndex
CREATE INDEX "PointsPolicy_effectiveFrom_idx" ON "PointsPolicy"("effectiveFrom");

-- CreateIndex
CREATE INDEX "WebhookAttempt_outcome_startedAt_idx" ON "WebhookAttempt"("outcome", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WebhookAttempt_eventId_attemptNo_key" ON "WebhookAttempt"("eventId", "attemptNo");

-- CreateIndex
CREATE INDEX "LegalDocument_key_effectiveFrom_idx" ON "LegalDocument"("key", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "LegalDocument_key_version_key" ON "LegalDocument"("key", "version");

-- CreateIndex
CREATE INDEX "LegalAcceptance_userId_acceptedAt_idx" ON "LegalAcceptance"("userId", "acceptedAt");

-- CreateIndex
CREATE INDEX "LegalAcceptance_documentId_acceptedAt_idx" ON "LegalAcceptance"("documentId", "acceptedAt");

-- CreateIndex
CREATE INDEX "Attribution_registeredAt_idx" ON "Attribution"("registeredAt");

-- CreateIndex
CREATE INDEX "Attribution_verifiedAt_idx" ON "Attribution"("verifiedAt");

-- CreateIndex
CREATE INDEX "Attribution_fundedAt_idx" ON "Attribution"("fundedAt");

-- CreateIndex
CREATE INDEX "Attribution_firstTradedAt_idx" ON "Attribution"("firstTradedAt");

-- CreateIndex
CREATE UNIQUE INDEX "KycCase_supersededById_key" ON "KycCase"("supersededById");

-- CreateIndex
CREATE INDEX "KycCase_nextReviewDueAt_idx" ON "KycCase"("nextReviewDueAt");

-- CreateIndex
CREATE UNIQUE INDEX "KycCase_userId_cycle_key" ON "KycCase"("userId", "cycle");

-- CreateIndex
CREATE INDEX "MarketAnalysis_instrumentId_publishedAt_idx" ON "MarketAnalysis"("instrumentId", "publishedAt");

-- CreateIndex
CREATE INDEX "PointsEntry_expiresAt_idx" ON "PointsEntry"("expiresAt");

-- CreateIndex
CREATE INDEX "ThirdPartyConsent_integrationId_userId_acceptedAt_idx" ON "ThirdPartyConsent"("integrationId", "userId", "acceptedAt");

-- CreateIndex
CREATE INDEX "TrustedDevice_expiresAt_idx" ON "TrustedDevice"("expiresAt");

-- CreateIndex
CREATE INDEX "WebhookEvent_retainUntil_idx" ON "WebhookEvent"("retainUntil");

-- AddForeignKey
ALTER TABLE "AdminUser" ADD CONSTRAINT "AdminUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VerificationToken" ADD CONSTRAINT "VerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycCase" ADD CONSTRAINT "KycCase_supersededById_fkey" FOREIGN KEY ("supersededById") REFERENCES "KycCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycCase" ADD CONSTRAINT "KycCase_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketAnalysis" ADD CONSTRAINT "MarketAnalysis_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebhookAttempt" ADD CONSTRAINT "WebhookAttempt_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "WebhookEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "LegalDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LegalAcceptance" ADD CONSTRAINT "LegalAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────────────────────────────────────────────────────
-- Constraints Prisma cannot express. These are the invariants that were
-- previously enforced only by a comment.
-- ─────────────────────────────────────────────────────────────────────────

-- At most one primary address per kind per user. Residency drives KYC and
-- jurisdiction eligibility, so three primaries is not a cosmetic problem.
CREATE UNIQUE INDEX "Address_one_primary_per_kind"
  ON "Address" ("userId", "kind")
  WHERE "isPrimary";

-- At most one OPEN KYC case per user. Decided cases stay immutable and a
-- re-verification opens a new cycle; this stops two live cases racing.
CREATE UNIQUE INDEX "KycCase_one_open_per_user"
  ON "KycCase" ("userId")
  WHERE "status" IN ('NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'ACTION_REQUIRED');

-- A self-transfer posts two legs to the same account and nets to nothing while
-- looking like a movement.
ALTER TABLE "InternalTransfer"
  ADD CONSTRAINT "InternalTransfer_distinct_accounts"
  CHECK ("fromAccountId" <> "toAccountId");

-- A ledger entry of zero moves nothing and only pollutes the balance derivation.
ALTER TABLE "LedgerEntry"
  ADD CONSTRAINT "LedgerEntry_nonzero"
  CHECK ("amountMinor" <> 0);
