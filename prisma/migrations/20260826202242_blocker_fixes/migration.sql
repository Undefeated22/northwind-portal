-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MovementStatus" ADD VALUE 'BROADCAST';
ALTER TYPE "MovementStatus" ADD VALUE 'AWAITING_CONFIRMATION';
ALTER TYPE "MovementStatus" ADD VALUE 'REVERSED';

-- DropForeignKey
ALTER TABLE "CopyAllocation" DROP CONSTRAINT "CopyAllocation_followerId_fkey";

-- DropForeignKey
ALTER TABLE "CopyFollower" DROP CONSTRAINT "CopyFollower_accountId_fkey";

-- DropForeignKey
ALTER TABLE "CopyFollower" DROP CONSTRAINT "CopyFollower_providerId_fkey";

-- DropForeignKey
ALTER TABLE "CopyFollower" DROP CONSTRAINT "CopyFollower_userId_fkey";

-- DropForeignKey
ALTER TABLE "CopyProvider" DROP CONSTRAINT "CopyProvider_accountId_fkey";

-- DropForeignKey
ALTER TABLE "CopyProvider" DROP CONSTRAINT "CopyProvider_userId_fkey";

-- DropForeignKey
ALTER TABLE "Deposit" DROP CONSTRAINT "Deposit_accountId_fkey";

-- DropForeignKey
ALTER TABLE "Document" DROP CONSTRAINT "Document_userId_fkey";

-- DropForeignKey
ALTER TABLE "KycCase" DROP CONSTRAINT "KycCase_userId_fkey";

-- DropForeignKey
ALTER TABLE "KycProviderCheck" DROP CONSTRAINT "KycProviderCheck_caseId_fkey";

-- DropForeignKey
ALTER TABLE "LeaderboardSnapshot" DROP CONSTRAINT "LeaderboardSnapshot_competitionId_fkey";

-- DropForeignKey
ALTER TABLE "LeaderboardSnapshot" DROP CONSTRAINT "LeaderboardSnapshot_participantId_fkey";

-- DropForeignKey
ALTER TABLE "LedgerEntry" DROP CONSTRAINT "LedgerEntry_accountId_fkey";

-- DropForeignKey
ALTER TABLE "Order" DROP CONSTRAINT "Order_accountId_fkey";

-- DropForeignKey
ALTER TABLE "PointsEntry" DROP CONSTRAINT "PointsEntry_userId_fkey";

-- DropForeignKey
ALTER TABLE "Position" DROP CONSTRAINT "Position_accountId_fkey";

-- DropForeignKey
ALTER TABLE "ProviderPerformance" DROP CONSTRAINT "ProviderPerformance_providerId_fkey";

-- DropForeignKey
ALTER TABLE "SecurityEvent" DROP CONSTRAINT "SecurityEvent_userId_fkey";

-- DropForeignKey
ALTER TABLE "SupportMessage" DROP CONSTRAINT "SupportMessage_authorUserId_fkey";

-- DropForeignKey
ALTER TABLE "Trade" DROP CONSTRAINT "Trade_accountId_fkey";

-- DropForeignKey
ALTER TABLE "Trade" DROP CONSTRAINT "Trade_orderId_fkey";

-- DropForeignKey
ALTER TABLE "Withdrawal" DROP CONSTRAINT "Withdrawal_accountId_fkey";

-- DropIndex
DROP INDEX "KycProviderCheck_status_idx";

-- AlterTable
ALTER TABLE "Deposit" ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "KycProviderCheck" DROP COLUMN "rawResponse",
DROP COLUMN "status",
ADD COLUMN     "requestPayload" JSONB;

-- AlterTable
ALTER TABLE "SecurityEvent" ALTER COLUMN "userId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SupportMessage" ALTER COLUMN "authorUserId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Withdrawal" ADD COLUMN     "reversalReason" TEXT,
ADD COLUMN     "reversedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "KycProviderCheckResult" (
    "id" TEXT NOT NULL,
    "status" "ProviderCheckStatus" NOT NULL,
    "rawResponse" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KycProviderCheckResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KycProviderCheckResult_checkId_receivedAt_idx" ON "KycProviderCheckResult"("checkId", "receivedAt");

-- CreateIndex
CREATE INDEX "KycProviderCheckResult_status_receivedAt_idx" ON "KycProviderCheckResult"("status", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TradingAccount_id_currency_scale_key" ON "TradingAccount"("id", "currency", "scale");

-- AddForeignKey
ALTER TABLE "SecurityEvent" ADD CONSTRAINT "SecurityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycCase" ADD CONSTRAINT "KycCase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycProviderCheck" ADD CONSTRAINT "KycProviderCheck_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "KycCase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KycProviderCheckResult" ADD CONSTRAINT "KycProviderCheckResult_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "KycProviderCheck"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_currency_scale_fkey" FOREIGN KEY ("accountId", "currency", "scale") REFERENCES "TradingAccount"("id", "currency", "scale") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Deposit" ADD CONSTRAINT "Deposit_accountId_currency_scale_fkey" FOREIGN KEY ("accountId", "currency", "scale") REFERENCES "TradingAccount"("id", "currency", "scale") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Withdrawal" ADD CONSTRAINT "Withdrawal_accountId_currency_scale_fkey" FOREIGN KEY ("accountId", "currency", "scale") REFERENCES "TradingAccount"("id", "currency", "scale") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TradingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TradingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Position" ADD CONSTRAINT "Position_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TradingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyProvider" ADD CONSTRAINT "CopyProvider_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyProvider" ADD CONSTRAINT "CopyProvider_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TradingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderPerformance" ADD CONSTRAINT "ProviderPerformance_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "CopyProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyFollower" ADD CONSTRAINT "CopyFollower_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "CopyProvider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyFollower" ADD CONSTRAINT "CopyFollower_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyFollower" ADD CONSTRAINT "CopyFollower_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "TradingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyAllocation" ADD CONSTRAINT "CopyAllocation_followerId_fkey" FOREIGN KEY ("followerId") REFERENCES "CopyFollower"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaderboardSnapshot" ADD CONSTRAINT "LeaderboardSnapshot_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaderboardSnapshot" ADD CONSTRAINT "LeaderboardSnapshot_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "CompetitionParticipant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointsEntry" ADD CONSTRAINT "PointsEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

