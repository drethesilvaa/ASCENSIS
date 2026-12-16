-- Test duel ledger: both athletes agreed to show each other their attempts.
ALTER TABLE "Rivalry" ADD COLUMN "shareValues" BOOLEAN NOT NULL DEFAULT false;
