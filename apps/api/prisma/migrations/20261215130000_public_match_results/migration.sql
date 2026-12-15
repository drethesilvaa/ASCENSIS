-- Friend-sharing switch for match results (result and score), off by default. Additive.
ALTER TABLE "Profile" ADD COLUMN "publicMatchResults" BOOLEAN NOT NULL DEFAULT false;
