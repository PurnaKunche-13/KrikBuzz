ALTER TABLE "User" ADD COLUMN "authSubject" TEXT;
CREATE UNIQUE INDEX "User_authSubject_key" ON "User"("authSubject");
