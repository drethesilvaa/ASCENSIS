-- CreateTable
CREATE TABLE "CoachCheckIn" (
    "id" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "weekStart" TEXT NOT NULL,
    "energy" INTEGER NOT NULL,
    "sleep" INTEGER NOT NULL,
    "soreness" INTEGER NOT NULL,
    "stress" INTEGER NOT NULL,
    "adherence" INTEGER,
    "bodyweightKg" DOUBLE PRECISION,
    "win" TEXT,
    "struggle" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoachComment" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "checkInId" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "draftedBy" TEXT NOT NULL DEFAULT 'human',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoachComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachCheckIn_athleteId_weekStart_idx" ON "CoachCheckIn"("athleteId", "weekStart");

-- CreateIndex
CREATE UNIQUE INDEX "CoachCheckIn_athleteId_weekStart_key" ON "CoachCheckIn"("athleteId", "weekStart");

-- CreateIndex
CREATE INDEX "CoachComment_checkInId_createdAt_idx" ON "CoachComment"("checkInId", "createdAt");

-- CreateIndex
CREATE INDEX "CoachComment_coachId_athleteId_idx" ON "CoachComment"("coachId", "athleteId");

-- AddForeignKey
ALTER TABLE "CoachCheckIn" ADD CONSTRAINT "CoachCheckIn_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachComment" ADD CONSTRAINT "CoachComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachComment" ADD CONSTRAINT "CoachComment_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "CoachCheckIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;
