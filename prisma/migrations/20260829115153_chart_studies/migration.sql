-- CreateEnum
CREATE TYPE "StudyKind" AS ENUM ('SMA', 'EMA', 'LEVEL');

-- CreateTable
CREATE TABLE "ChartStudy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "instrumentId" TEXT NOT NULL,
    "kind" "StudyKind" NOT NULL,
    "period" INTEGER,
    "priceMinor" BIGINT,
    "colorSlot" INTEGER NOT NULL DEFAULT 1,
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChartStudy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChartStudy_userId_instrumentId_idx" ON "ChartStudy"("userId", "instrumentId");

-- AddForeignKey
ALTER TABLE "ChartStudy" ADD CONSTRAINT "ChartStudy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChartStudy" ADD CONSTRAINT "ChartStudy_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE CASCADE ON UPDATE CASCADE;
