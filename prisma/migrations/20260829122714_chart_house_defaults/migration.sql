-- AlterTable
ALTER TABLE "ChartStudy" ADD COLUMN     "createdByUserId" TEXT,
ALTER COLUMN "userId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "ChartStudy_instrumentId_userId_idx" ON "ChartStudy"("instrumentId", "userId");

-- AddForeignKey
ALTER TABLE "ChartStudy" ADD CONSTRAINT "ChartStudy_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
