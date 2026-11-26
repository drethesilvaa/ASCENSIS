-- Coaches send workouts (strength, run, hybrid and more) to the athletes they coach.
-- CreateTable
CREATE TABLE "CoachWorkout" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "restSec" INTEGER,
    "note" TEXT,
    "dueOn" TEXT,
    "status" TEXT NOT NULL DEFAULT 'assigned',
    "activityId" UUID,
    "editedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "planId" UUID,
    "week" INTEGER,
    "day" INTEGER,
    "organisationId" UUID,

    CONSTRAINT "CoachWorkout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CoachWorkout_activityId_key" ON "CoachWorkout"("activityId");

-- CreateIndex
CREATE INDEX "CoachWorkout_athleteId_status_idx" ON "CoachWorkout"("athleteId", "status");

-- CreateIndex
CREATE INDEX "CoachWorkout_coachId_createdAt_idx" ON "CoachWorkout"("coachId", "createdAt");

-- CreateIndex
CREATE INDEX "CoachWorkout_planId_idx" ON "CoachWorkout"("planId");

-- AddForeignKey
ALTER TABLE "CoachWorkout" ADD CONSTRAINT "CoachWorkout_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachWorkout" ADD CONSTRAINT "CoachWorkout_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachWorkout" ADD CONSTRAINT "CoachWorkout_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachWorkout" ADD CONSTRAINT "CoachWorkout_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
