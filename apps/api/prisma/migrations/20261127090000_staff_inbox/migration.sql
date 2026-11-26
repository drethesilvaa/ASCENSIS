-- Staff inbox: notes on coach checks and reports, snoozed staff items.
ALTER TABLE "CoachAttestation" ADD COLUMN "decisionNote" TEXT, ADD COLUMN "decidedAt" TIMESTAMP(3);
ALTER TABLE "Report" ADD COLUMN "resolvedById" UUID, ADD COLUMN "resolutionNote" TEXT;

CREATE TABLE "StaffSnooze" (
    "kind" TEXT NOT NULL,
    "itemId" UUID NOT NULL,
    "until" TIMESTAMP(3) NOT NULL,
    "snoozedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StaffSnooze_pkey" PRIMARY KEY ("kind","itemId")
);
CREATE INDEX "StaffSnooze_until_idx" ON "StaffSnooze"("until");

