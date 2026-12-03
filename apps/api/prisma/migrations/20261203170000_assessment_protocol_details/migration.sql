ALTER TABLE "Assessment" ADD COLUMN "protocolDetails" JSONB;
ALTER TABLE "Assessment" ADD COLUMN "coachVerified" BOOLEAN NOT NULL DEFAULT false;
