-- CreateTable
CREATE TABLE "CoachClient" (
    "coachId" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "goals" TEXT NOT NULL DEFAULT '',
    "privateNotes" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startedOn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachClient_pkey" PRIMARY KEY ("coachId","athleteId")
);

-- CreateIndex
CREATE INDEX "CoachClient_coachId_status_idx" ON "CoachClient"("coachId", "status");

-- CreateIndex
CREATE INDEX "CoachClient_athleteId_idx" ON "CoachClient"("athleteId");

-- AddForeignKey
ALTER TABLE "CoachClient" ADD CONSTRAINT "CoachClient_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachClient" ADD CONSTRAINT "CoachClient_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
