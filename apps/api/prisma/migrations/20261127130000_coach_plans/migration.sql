-- Coach training plans and the coach library.
-- CreateTable
CREATE TABLE "CoachPlan" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "organisationId" UUID,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "weeks" INTEGER NOT NULL,
    "startsOn" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoachLibraryItem" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachLibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachPlan_athleteId_idx" ON "CoachPlan"("athleteId");

-- CreateIndex
CREATE INDEX "CoachPlan_coachId_createdAt_idx" ON "CoachPlan"("coachId", "createdAt");

-- CreateIndex
CREATE INDEX "CoachLibraryItem_coachId_updatedAt_idx" ON "CoachLibraryItem"("coachId", "updatedAt");

-- AddForeignKey
ALTER TABLE "CoachWorkout" ADD CONSTRAINT "CoachWorkout_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CoachPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachPlan" ADD CONSTRAINT "CoachPlan_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachPlan" ADD CONSTRAINT "CoachPlan_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachPlan" ADD CONSTRAINT "CoachPlan_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachLibraryItem" ADD CONSTRAINT "CoachLibraryItem_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
