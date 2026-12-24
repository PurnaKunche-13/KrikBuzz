CREATE TABLE "RewardImage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "data" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RewardImage_id_check" CHECK ("id" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "RewardImage_size_check" CHECK (octet_length("data") BETWEEN 1 AND 262144)
);
-- All direct client access is denied; NestJS serves public read-only WebP assets.
ALTER TABLE "RewardImage" ENABLE ROW LEVEL SECURITY;
