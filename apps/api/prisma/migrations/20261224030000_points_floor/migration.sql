BEGIN;
-- Index account-scoped practice settlement order and selected match history.
CREATE INDEX "PracticePrediction_userId_settledAt_createdAt_id_idx" ON "PracticePrediction"("userId","settledAt","createdAt","id");
CREATE INDEX "PracticePrediction_userId_matchId_createdAt_idx" ON "PracticePrediction"("userId","matchId","createdAt");
-- Repair any pre-existing negative balances with a traceable ledger adjustment.
INSERT INTO "Ledger" ("id","userId","reference","delta","kind")
SELECT 'floor-v157-' || "id", "id", 'balance-floor-v157:' || "id", -"points", 'BALANCE_FLOOR' FROM "User" WHERE "points"<0;
UPDATE "User" SET "points"=0 WHERE "points"<0;
ALTER TABLE "User" ADD CONSTRAINT "User_points_nonnegative" CHECK ("points">=0);
COMMIT;
