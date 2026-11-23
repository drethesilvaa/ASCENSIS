-- Creator clubs: an organisation run by a creator, joined with the creator's code.
ALTER TABLE "Organisation" ADD COLUMN "influencerId" UUID;

CREATE UNIQUE INDEX "Organisation_influencerId_key" ON "Organisation"("influencerId");

ALTER TABLE "Organisation" ADD CONSTRAINT "Organisation_influencerId_fkey" FOREIGN KEY ("influencerId") REFERENCES "Influencer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
