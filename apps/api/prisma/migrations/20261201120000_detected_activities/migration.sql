-- Workouts found by the health sync, held for the athlete to review before they count (additive).
-- CreateEnum
CREATE TYPE "DetectedActivityStatus" AS ENUM ('pending', 'confirmed', 'discarded');

-- AlterTable
ALTER TABLE "HealthConnection" ADD COLUMN     "reviewImports" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "DetectedActivity" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" "ActivitySource" NOT NULL,
    "externalId" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "sourceApp" TEXT,
    "payload" JSONB NOT NULL,
    "primaryId" UUID,
    "status" "DetectedActivityStatus" NOT NULL DEFAULT 'pending',
    "activityId" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DetectedActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DetectedActivity_userId_status_startedAt_idx" ON "DetectedActivity"("userId", "status", "startedAt");

-- CreateIndex
CREATE INDEX "DetectedActivity_status_createdAt_idx" ON "DetectedActivity"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DetectedActivity_userId_provider_externalId_key" ON "DetectedActivity"("userId", "provider", "externalId");

-- AddForeignKey
ALTER TABLE "DetectedActivity" ADD CONSTRAINT "DetectedActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DetectedActivity" ADD CONSTRAINT "DetectedActivity_primaryId_fkey" FOREIGN KEY ("primaryId") REFERENCES "DetectedActivity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

