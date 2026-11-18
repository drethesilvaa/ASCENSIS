ALTER TABLE "ExternalConnection" ADD COLUMN "oauthStateHash" TEXT;
ALTER TABLE "ExternalConnection" ADD COLUMN "oauthStateExpiresAt" TIMESTAMP(3);
