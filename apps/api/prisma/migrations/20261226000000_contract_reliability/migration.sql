ALTER TABLE "EventOutbox" ADD COLUMN "settledAt" TIMESTAMP(3);
CREATE INDEX "EventOutbox_settledAt_createdAt_idx" ON "EventOutbox"("settledAt","createdAt");
CREATE TABLE "ContractAIJob" (
  "eventId" TEXT NOT NULL PRIMARY KEY, "matchId" TEXT NOT NULL, "sequence" INTEGER NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0, "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leaseUntil" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "summary" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ContractAIJob_completedAt_nextAttemptAt_idx" ON "ContractAIJob"("completedAt","nextAttemptAt");
CREATE INDEX "ContractAIJob_matchId_sequence_idx" ON "ContractAIJob"("matchId","sequence");
