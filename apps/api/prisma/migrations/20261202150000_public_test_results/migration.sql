-- Friends may see this athlete's standardized test scores (feed, test screen). Off until the athlete turns it on.
ALTER TABLE "Profile" ADD COLUMN "publicTestResults" BOOLEAN NOT NULL DEFAULT false;
