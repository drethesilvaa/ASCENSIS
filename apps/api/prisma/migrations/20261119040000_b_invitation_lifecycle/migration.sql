ALTER TABLE "OrganisationInvitation" ADD COLUMN "declinedAt" TIMESTAMP(3);
DROP INDEX "OrganisationInvitation_organisationId_userId_acceptedAt_key";
CREATE INDEX "OrganisationInvitation_organisationId_userId_acceptedAt_declinedAt_idx" ON "OrganisationInvitation"("organisationId", "userId", "acceptedAt", "declinedAt");
