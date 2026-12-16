ALTER TABLE "Profile" ADD COLUMN "publicSessionDetails" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Profile" ADD COLUMN "sharingPromptPending" BOOLEAN NOT NULL DEFAULT false;
-- Accounts that already exist keep what they share and are asked once.
UPDATE "Profile" SET "sharingPromptPending" = true;
-- New accounts only: existing rows keep their value.
ALTER TABLE "Profile" ALTER COLUMN "publicMatchResults" SET DEFAULT true;
