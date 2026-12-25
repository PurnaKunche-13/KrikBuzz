-- Preserve all historical orders; never manufacture addresses or delivery dates.
ALTER TABLE "Redemption"
  ADD COLUMN "delivery" JSONB,
  ADD COLUMN "estimatedDeliveryDate" DATE,
  ADD COLUMN "courier" TEXT,
  ADD COLUMN "trackingNumber" TEXT,
  ADD COLUMN "shipmentNote" TEXT,
  ADD COLUMN "deliveryInitiatedAt" TIMESTAMP(3),
  ADD COLUMN "shippedAt" TIMESTAMP(3),
  ADD COLUMN "outForDeliveryAt" TIMESTAMP(3),
  ADD COLUMN "deliveredAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ALTER COLUMN "status" SET DEFAULT 'ORDER_PLACED';

UPDATE "Redemption" SET "status" = 'ORDER_PLACED' WHERE "status" = 'PENDING';
CREATE INDEX "Redemption_userId_createdAt_idx" ON "Redemption"("userId", "createdAt");
CREATE INDEX "Redemption_status_createdAt_idx" ON "Redemption"("status", "createdAt");
