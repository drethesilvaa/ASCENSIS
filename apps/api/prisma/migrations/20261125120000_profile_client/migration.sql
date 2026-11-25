-- Device platform and app version the athlete last used, so iOS and Android users can be told apart.

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN "lastAppVersion" TEXT,
ADD COLUMN "lastPlatform" TEXT,
ADD COLUMN "lastSeenAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Profile_lastPlatform_idx" ON "Profile"("lastPlatform");
