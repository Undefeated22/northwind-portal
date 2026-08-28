-- CreateEnum
CREATE TYPE "MetricSource" AS ENUM ('INTERNAL', 'MARKET_FEED', 'RESEARCH_FEED', 'BROKER');

-- CreateEnum
CREATE TYPE "MetricUnit" AS ENUM ('MONEY_MINOR', 'COUNT', 'PERCENT_BPS', 'RATIO', 'DURATION_MS');

-- CreateEnum
CREATE TYPE "ChartKind" AS ENUM ('LINE', 'AREA', 'BAR', 'DONUT', 'STAT', 'CANDLE');

-- CreateEnum
CREATE TYPE "ChartSurface" AS ENUM ('ADMIN_OVERVIEW', 'ADMIN_TRADING', 'CLIENT_DASHBOARD', 'CLIENT_TOOLS');

-- CreateTable
CREATE TABLE "MetricDefinition" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT,
    "source" "MetricSource" NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "unit" "MetricUnit" NOT NULL,
    "currency" CHAR(3),
    "scale" INTEGER NOT NULL DEFAULT 2,
    "refreshSeconds" INTEGER NOT NULL DEFAULT 300,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetricDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricSample" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "value" BIGINT NOT NULL,
    "bucket" TEXT,
    "meta" JSONB,
    "metricId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MetricSample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChartDefinition" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "kind" "ChartKind" NOT NULL,
    "surface" "ChartSurface" NOT NULL,
    "ordinal" INTEGER NOT NULL DEFAULT 0,
    "span" INTEGER NOT NULL DEFAULT 2,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "thresholds" JSONB,
    "windowDays" INTEGER NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChartDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChartSeries" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "colorSlot" INTEGER NOT NULL DEFAULT 1,
    "ordinal" INTEGER NOT NULL DEFAULT 0,
    "chartId" TEXT NOT NULL,
    "metricId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChartSeries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MetricDefinition_key_key" ON "MetricDefinition"("key");

-- CreateIndex
CREATE INDEX "MetricDefinition_source_isActive_idx" ON "MetricDefinition"("source", "isActive");

-- CreateIndex
CREATE INDEX "MetricSample_metricId_at_idx" ON "MetricSample"("metricId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "MetricSample_metricId_at_bucket_key" ON "MetricSample"("metricId", "at", "bucket");

-- CreateIndex
CREATE UNIQUE INDEX "ChartDefinition_key_key" ON "ChartDefinition"("key");

-- CreateIndex
CREATE INDEX "ChartDefinition_surface_isActive_ordinal_idx" ON "ChartDefinition"("surface", "isActive", "ordinal");

-- CreateIndex
CREATE INDEX "ChartSeries_chartId_ordinal_idx" ON "ChartSeries"("chartId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "ChartSeries_chartId_metricId_key" ON "ChartSeries"("chartId", "metricId");

-- AddForeignKey
ALTER TABLE "MetricSample" ADD CONSTRAINT "MetricSample_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "MetricDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChartSeries" ADD CONSTRAINT "ChartSeries_chartId_fkey" FOREIGN KEY ("chartId") REFERENCES "ChartDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChartSeries" ADD CONSTRAINT "ChartSeries_metricId_fkey" FOREIGN KEY ("metricId") REFERENCES "MetricDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

