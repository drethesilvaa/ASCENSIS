-- CreateTable
CREATE TABLE "AppRelease" (
    "id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "buildNumber" INTEGER NOT NULL,
    "easBuildId" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppRelease_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AppRelease_easBuildId_key" ON "AppRelease"("easBuildId");

-- CreateIndex
CREATE INDEX "AppRelease_platform_availableAt_idx" ON "AppRelease"("platform", "availableAt");
