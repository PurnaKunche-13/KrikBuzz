CREATE TABLE "QuizQuestion" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "q" TEXT NOT NULL,
  "options" JSONB NOT NULL,
  "correctOption" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "QuizQuestion_one_active" ON "QuizQuestion" ("active") WHERE "active" = true;
CREATE TABLE "DreamRoster" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "category" TEXT NOT NULL,
  "competition" TEXT NOT NULL,
  "teamName" TEXT NOT NULL,
  "players" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "DreamRoster_category_competition_teamName_key" ON "DreamRoster"("category", "competition", "teamName");
