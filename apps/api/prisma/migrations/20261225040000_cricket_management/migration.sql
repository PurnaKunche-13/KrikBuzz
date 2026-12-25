-- CreateEnum
CREATE TYPE "CricketCategory" AS ENUM ('INTERNATIONAL', 'FRANCHISE', 'WOMEN', 'DOMESTIC');

-- CreateEnum
CREATE TYPE "CricketFormat" AS ENUM ('T20', 'ODI', 'TEST', 'T10', 'HUNDRED');

-- CreateEnum
CREATE TYPE "CricketSeasonStatus" AS ENUM ('UPCOMING', 'ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "CricketRole" AS ENUM ('BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKETKEEPER');

-- CreateEnum
CREATE TYPE "CricketAvailability" AS ENUM ('AVAILABLE', 'INJURED', 'UNAVAILABLE');

-- CreateEnum
CREATE TYPE "DreamEventStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'LOCKED', 'RESULTS', 'CANCELLED');

-- CreateTable
CREATE TABLE "CricketTournament" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "category" "CricketCategory" NOT NULL,
    "format" "CricketFormat" NOT NULL,
    "logoUrl" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "startDate" DATE,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CricketTournament_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketSeason" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "CricketSeasonStatus" NOT NULL DEFAULT 'UPCOMING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CricketSeason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketTeam" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "logoUrl" TEXT NOT NULL DEFAULT '',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CricketTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketPlayer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nationality" TEXT NOT NULL,
    "role" "CricketRole" NOT NULL,
    "photoUrl" TEXT NOT NULL DEFAULT '',
    "availability" "CricketAvailability" NOT NULL DEFAULT 'AVAILABLE',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CricketPlayer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketSeasonTeam" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "CricketSeasonTeam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CricketSquadMember" (
    "id" TEXT NOT NULL,
    "participationId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "CricketSquadMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DreamEvent" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "minPlayers" INTEGER NOT NULL DEFAULT 11,
    "maxPlayers" INTEGER NOT NULL DEFAULT 11,
    "maxPerTeam" INTEGER NOT NULL DEFAULT 11,
    "requireCaptain" BOOLEAN NOT NULL DEFAULT true,
    "requireVice" BOOLEAN NOT NULL DEFAULT true,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" "DreamEventStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "resultsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DreamEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DreamEventTeam" (
    "eventId" TEXT NOT NULL,
    "participationId" TEXT NOT NULL,

    CONSTRAINT "DreamEventTeam_pkey" PRIMARY KEY ("eventId","participationId")
);

-- CreateTable
CREATE TABLE "DreamEntry" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "awardPoints" INTEGER,
    "points" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DreamEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CricketTournament_name_key" ON "CricketTournament"("name");

-- CreateIndex
CREATE INDEX "CricketTournament_category_active_archivedAt_idx" ON "CricketTournament"("category", "active", "archivedAt");

-- CreateIndex
CREATE INDEX "CricketSeason_tournamentId_status_year_idx" ON "CricketSeason"("tournamentId", "status", "year");

-- CreateIndex
CREATE UNIQUE INDEX "CricketSeason_tournamentId_name_key" ON "CricketSeason"("tournamentId", "name");

-- CreateIndex
CREATE INDEX "CricketTeam_archivedAt_name_idx" ON "CricketTeam"("archivedAt", "name");

-- CreateIndex
CREATE UNIQUE INDEX "CricketTeam_name_country_key" ON "CricketTeam"("name", "country");

-- CreateIndex
CREATE INDEX "CricketPlayer_archivedAt_name_idx" ON "CricketPlayer"("archivedAt", "name");

-- CreateIndex
CREATE INDEX "CricketSeasonTeam_seasonId_removedAt_idx" ON "CricketSeasonTeam"("seasonId", "removedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CricketSeasonTeam_seasonId_teamId_key" ON "CricketSeasonTeam"("seasonId", "teamId");

-- CreateIndex
CREATE INDEX "CricketSquadMember_participationId_removedAt_idx" ON "CricketSquadMember"("participationId", "removedAt");

-- CreateIndex
CREATE INDEX "CricketSquadMember_playerId_removedAt_idx" ON "CricketSquadMember"("playerId", "removedAt");

-- CreateIndex
CREATE INDEX "DreamEvent_seasonId_status_deadline_idx" ON "DreamEvent"("seasonId", "status", "deadline");

-- CreateIndex
CREATE INDEX "DreamEntry_userId_createdAt_idx" ON "DreamEntry"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "DreamEntry_eventId_createdAt_idx" ON "DreamEntry"("eventId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DreamEntry_eventId_userId_key" ON "DreamEntry"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "CricketSeason" ADD CONSTRAINT "CricketSeason_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "CricketTournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CricketSeasonTeam" ADD CONSTRAINT "CricketSeasonTeam_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "CricketSeason"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CricketSeasonTeam" ADD CONSTRAINT "CricketSeasonTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "CricketTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CricketSquadMember" ADD CONSTRAINT "CricketSquadMember_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "CricketSeasonTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CricketSquadMember" ADD CONSTRAINT "CricketSquadMember_playerId_fkey" FOREIGN KEY ("playerId") REFERENCES "CricketPlayer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DreamEvent" ADD CONSTRAINT "DreamEvent_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "CricketSeason"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DreamEventTeam" ADD CONSTRAINT "DreamEventTeam_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "DreamEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DreamEventTeam" ADD CONSTRAINT "DreamEventTeam_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "CricketSeasonTeam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DreamEntry" ADD CONSTRAINT "DreamEntry_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "DreamEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DreamEntry" ADD CONSTRAINT "DreamEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A player may have only one current membership of a given squad; historical tenures are retained.
CREATE UNIQUE INDEX "CricketSquadMember_current_key" ON "CricketSquadMember" ("participationId", "playerId") WHERE "removedAt" IS NULL;

-- Initial curated competition names only. No fabricated season, team, or player rosters.
INSERT INTO "CricketTournament" ("id", "name", "shortName", "category", "format", "active", "createdAt", "updatedAt") VALUES
('cricket-international-01', 'ICC Cricket World Cup', 'CWC', 'INTERNATIONAL', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-02', 'ICC T20 World Cup', 'T20WC', 'INTERNATIONAL', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-03', 'ICC Champions Trophy', 'CT', 'INTERNATIONAL', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-04', 'ICC World Test Championship', 'WTC', 'INTERNATIONAL', 'TEST', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-05', 'Asia Cup', 'Asia Cup', 'INTERNATIONAL', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-06', 'ICC Under-19 World Cup', 'U19 WC', 'INTERNATIONAL', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-international-07', 'International Bilateral Series', 'Bilateral', 'INTERNATIONAL', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-01', 'Indian Premier League (IPL)', 'IPL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-02', 'Big Bash League (BBL)', 'BBL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-03', 'Pakistan Super League (PSL)', 'PSL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-04', 'Caribbean Premier League (CPL)', 'CPL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-05', 'Bangladesh Premier League (BPL)', 'BPL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-06', 'Lanka Premier League (LPL)', 'LPL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-07', 'SA20', 'SA20', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-08', 'International League T20 (ILT20)', 'ILT20', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-09', 'Major League Cricket (MLC)', 'MLC', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-10', 'The Hundred', 'Hundred', 'FRANCHISE', 'HUNDRED', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-11', 'Abu Dhabi T10', 'T10', 'FRANCHISE', 'T10', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-12', 'Nepal Premier League (NPL)', 'NPL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-franchise-13', 'Global Super League (GSL)', 'GSL', 'FRANCHISE', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-women-01', 'Women''s Premier League (WPL)', 'WPL', 'WOMEN', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-women-02', 'Women''s Big Bash League (WBBL)', 'WBBL', 'WOMEN', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-women-03', 'ICC Women''s World Cup', 'WWC', 'WOMEN', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-women-04', 'ICC Women''s T20 World Cup', 'WT20WC', 'WOMEN', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-women-05', 'The Hundred Women''s', 'Hundred W', 'WOMEN', 'HUNDRED', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-01', 'Ranji Trophy', 'Ranji', 'DOMESTIC', 'TEST', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-02', 'Duleep Trophy', 'Duleep', 'DOMESTIC', 'TEST', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-03', 'Irani Cup', 'Irani', 'DOMESTIC', 'TEST', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-04', 'Vijay Hazare Trophy', 'VHT', 'DOMESTIC', 'ODI', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-05', 'Syed Mushtaq Ali Trophy', 'SMAT', 'DOMESTIC', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-06', 'Tamil Nadu Premier League (TNPL)', 'TNPL', 'DOMESTIC', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-07', 'Andhra Premier League (APL)', 'APL', 'DOMESTIC', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-08', 'Maharaja T20 Trophy', 'Maharaja', 'DOMESTIC', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
('cricket-domestic-09', 'Delhi Premier League (DPL)', 'DPL', 'DOMESTIC', 'T20', TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

-- Defensive row-level invariants for writes outside the application as well.
ALTER TABLE "CricketTournament" ADD CONSTRAINT "CricketTournament_dates_check" CHECK ("startDate" IS NULL OR "endDate" IS NULL OR "endDate" >= "startDate");
ALTER TABLE "CricketSeason" ADD CONSTRAINT "CricketSeason_dates_check" CHECK ("endDate" >= "startDate" AND "year" BETWEEN 1800 AND 2200);
ALTER TABLE "DreamEvent" ADD CONSTRAINT "DreamEvent_player_rules_check" CHECK ("minPlayers" BETWEEN 1 AND 11 AND "maxPlayers" BETWEEN "minPlayers" AND 11 AND "maxPerTeam" BETWEEN 1 AND "maxPlayers");
ALTER TABLE "DreamEntry" ADD CONSTRAINT "DreamEntry_points_check" CHECK (("awardPoints" IS NULL OR "awardPoints" BETWEEN 0 AND 10000) AND ("points" IS NULL OR "points" BETWEEN 0 AND 10000));
