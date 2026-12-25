CREATE TABLE "MatchOverPick" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "matchId" TEXT NOT NULL,
 "game" INTEGER NOT NULL, "innings" INTEGER NOT NULL, "over" INTEGER NOT NULL,
 "bucket" TEXT NOT NULL, "actual" TEXT, "points" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "MatchOverPick_userId_matchId_game_innings_over_key" ON "MatchOverPick"("userId","matchId","game","innings","over");
CREATE INDEX "MatchOverPick_matchId_game_innings_over_points_idx" ON "MatchOverPick"("matchId","game","innings","over","points");
CREATE INDEX "MatchOverPick_matchId_userId_idx" ON "MatchOverPick"("matchId","userId");
CREATE TABLE "MatchChat" (
 "id" TEXT NOT NULL PRIMARY KEY, "matchId" TEXT NOT NULL, "userId" TEXT NOT NULL,
 "name" TEXT NOT NULL, "text" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MatchChat_matchId_createdAt_idx" ON "MatchChat"("matchId","createdAt");
CREATE INDEX "MatchChat_userId_createdAt_idx" ON "MatchChat"("userId","createdAt");

CREATE INDEX "BallEvent_createdAt_idx" ON "BallEvent"("createdAt");
