-- AlterTable
ALTER TABLE "User" ADD COLUMN     "pauseReason" TEXT,
ADD COLUMN     "pauseUntil" TIMESTAMP(3),
ADD COLUMN     "pausedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "adaptiveAthlete" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ageGrading" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "distanceUnit" TEXT,
ADD COLUMN     "hideBodyweightViews" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "notApplicableAttributes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "restNudgeDismissedAt" TIMESTAMP(3),
ADD COLUMN     "sleepTargetHours" DOUBLE PRECISION,
ADD COLUMN     "swimUnit" TEXT,
ADD COLUMN     "weightUnit" TEXT;

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "assisted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "indoor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "sessionGroupId" UUID;

-- CreateTable
CREATE TABLE "BodyweightEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kg" DOUBLE PRECISION NOT NULL,
    "measuredAt" TIMESTAMP(3) NOT NULL,
    "localDate" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BodyweightEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkoutTemplate" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "restSec" INTEGER,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkoutTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomExercise" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "movementGroup" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomExercise_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BodyweightEntry_userId_measuredAt_idx" ON "BodyweightEntry"("userId", "measuredAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "WorkoutTemplate_userId_name_key" ON "WorkoutTemplate"("userId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "CustomExercise_userId_key_key" ON "CustomExercise"("userId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "CustomExercise_userId_name_key" ON "CustomExercise"("userId", "name");

-- CreateIndex
CREATE INDEX "Activity_userId_sessionGroupId_idx" ON "Activity"("userId", "sessionGroupId");

-- AddForeignKey
ALTER TABLE "BodyweightEntry" ADD CONSTRAINT "BodyweightEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkoutTemplate" ADD CONSTRAINT "WorkoutTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomExercise" ADD CONSTRAINT "CustomExercise_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

