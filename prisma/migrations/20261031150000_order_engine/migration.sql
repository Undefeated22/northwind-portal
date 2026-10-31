-- The order engine: protective levels live on the position (an order's SL/TP
-- outlives the order that set them), and engine-raised orders say why.
CREATE TYPE "OrderOrigin" AS ENUM ('CLIENT', 'STOP_LOSS', 'TAKE_PROFIT', 'STOP_OUT');

ALTER TABLE "Order" ADD COLUMN "origin" "OrderOrigin" NOT NULL DEFAULT 'CLIENT';
ALTER TABLE "Order" ADD COLUMN "statusReason" TEXT;

ALTER TABLE "Position" ADD COLUMN "stopLossMinor" BIGINT;
ALTER TABLE "Position" ADD COLUMN "takeProfitMinor" BIGINT;

-- The engine scans working orders on every pass.
CREATE INDEX "Order_status_idx" ON "Order"("status");
