CREATE TABLE "CommunityItem" ("id" TEXT NOT NULL PRIMARY KEY,"kind" TEXT NOT NULL,"ownerId" TEXT NOT NULL,"ownerName" TEXT NOT NULL,"parentId" TEXT,"body" JSONB NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "CommunityItem_kind_createdAt_idx" ON "CommunityItem"("kind","createdAt");
CREATE INDEX "CommunityItem_parentId_idx" ON "CommunityItem"("parentId");
CREATE TABLE "FanAction" ("id" TEXT NOT NULL PRIMARY KEY,"userId" TEXT NOT NULL,"kind" TEXT NOT NULL,"target" TEXT NOT NULL,"value" TEXT NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE UNIQUE INDEX "FanAction_userId_kind_target_key" ON "FanAction"("userId","kind","target");
CREATE INDEX "FanAction_kind_target_idx" ON "FanAction"("kind","target");
