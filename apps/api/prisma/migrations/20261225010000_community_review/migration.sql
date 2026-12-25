ALTER TABLE "CommunityItem" ADD COLUMN "moderationStatus" TEXT NOT NULL DEFAULT 'APPROVED';
CREATE INDEX "CommunityItem_moderationStatus_createdAt_idx" ON "CommunityItem"("moderationStatus", "createdAt");
CREATE INDEX "Ledger_userId_kind_createdAt_idx" ON "Ledger"("userId", "kind", "createdAt");
