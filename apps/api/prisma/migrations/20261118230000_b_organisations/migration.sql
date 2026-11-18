CREATE TABLE "OrganisationChallengeTemplate" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "objective" JSONB NOT NULL,
    "rewardXp" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganisationChallengeTemplate_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OrganisationChallengeTemplate_organisationId_active_idx" ON "OrganisationChallengeTemplate"("organisationId", "active");
ALTER TABLE "OrganisationChallengeTemplate" ADD CONSTRAINT "OrganisationChallengeTemplate_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Challenge" ADD COLUMN "organisationId" UUID;
CREATE INDEX "Challenge_organisationId_idx" ON "Challenge"("organisationId");
ALTER TABLE "Challenge" ADD CONSTRAINT "Challenge_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
