ALTER TABLE "Profile"
  ADD COLUMN "publicActivitySummary" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "publicRecognition" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "publicRecords" BOOLEAN NOT NULL DEFAULT false;
