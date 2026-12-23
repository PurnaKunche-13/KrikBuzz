ALTER TABLE "Reward" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'Cricket',
ADD COLUMN "imageUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "PlatformUpdate" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformUpdate_pkey" PRIMARY KEY ("id")
);
