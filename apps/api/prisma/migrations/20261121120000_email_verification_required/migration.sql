-- New accounts must verify their email before using the app. Existing accounts are not affected.
ALTER TABLE "User" ADD COLUMN "emailVerificationRequired" BOOLEAN NOT NULL DEFAULT false;
