CREATE TABLE "PracticeCursor" (
  "matchId" TEXT NOT NULL PRIMARY KEY, "innings" INTEGER NOT NULL, "key" TEXT NOT NULL,
  "deliveries" JSONB NOT NULL, "legalBalls" INTEGER NOT NULL, "runs" INTEGER NOT NULL,
  "wickets" INTEGER NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "PracticePrediction" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "matchId" TEXT NOT NULL,
  "innings" INTEGER NOT NULL, "anchorKey" TEXT NOT NULL, "anchorCount" INTEGER NOT NULL,
  "outcome" TEXT NOT NULL, "targetBallId" TEXT, "actual" TEXT, "points" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'PENDING', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "settledAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "PracticePrediction_userId_matchId_innings_anchorCount_key" ON "PracticePrediction"("userId","matchId","innings","anchorCount");
CREATE INDEX "PracticePrediction_matchId_status_innings_idx" ON "PracticePrediction"("matchId","status","innings");
CREATE INDEX "PracticePrediction_matchId_targetBallId_idx" ON "PracticePrediction"("matchId","targetBallId");
CREATE INDEX "PracticePrediction_userId_createdAt_idx" ON "PracticePrediction"("userId","createdAt");
-- The browser must use the authenticated NestJS API, not direct table access.
ALTER TABLE "PracticeCursor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PracticePrediction" ENABLE ROW LEVEL SECURITY;
