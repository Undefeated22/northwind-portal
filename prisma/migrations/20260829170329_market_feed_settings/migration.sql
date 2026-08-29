-- CreateTable
CREATE TABLE "MarketFeedSetting" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "bars" INTEGER NOT NULL DEFAULT 120,
    "timeframe" TEXT NOT NULL DEFAULT 'H1',
    "refreshMs" INTEGER NOT NULL DEFAULT 2000,
    "streaming" BOOLEAN NOT NULL DEFAULT true,
    "driftBps" INTEGER NOT NULL DEFAULT 0,
    "volatilityBps" INTEGER NOT NULL DEFAULT 12,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "MarketFeedSetting_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "MarketFeedSetting" ADD CONSTRAINT "MarketFeedSetting_updatedByUserId_fkey" FOREIGN KEY ("updatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
