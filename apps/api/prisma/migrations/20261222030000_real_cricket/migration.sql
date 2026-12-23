ALTER TABLE "Match" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'demo', ADD COLUMN "providerState" TEXT, ADD COLUMN "lastSyncedAt" TIMESTAMP(3);
ALTER TABLE "BallEvent" ADD COLUMN "providerBallId" TEXT, ADD COLUMN "eventKind" TEXT NOT NULL DEFAULT 'DELIVERY';
CREATE TABLE "ProviderDelivery" ("matchId" TEXT NOT NULL,"providerBallId" TEXT NOT NULL,"fingerprint" TEXT NOT NULL,"eventId" TEXT NOT NULL,PRIMARY KEY("matchId","providerBallId"));
