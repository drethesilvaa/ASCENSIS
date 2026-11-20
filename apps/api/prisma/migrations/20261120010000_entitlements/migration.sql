-- Billing: paid features (challenges, coach) and who has access to them.
CREATE TYPE "PaidFeature" AS ENUM ('challenges', 'coach');
CREATE TYPE "EntitlementSource" AS ENUM ('store', 'comp');

CREATE TABLE "Entitlement" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "feature" "PaidFeature" NOT NULL,
    "source" "EntitlementSource" NOT NULL,
    "reference" TEXT,
    "expiresAt" TIMESTAMP(3),
    "grantedBy" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Entitlement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Entitlement_userId_feature_source_key" ON "Entitlement"("userId", "feature", "source");
CREATE INDEX "Entitlement_userId_idx" ON "Entitlement"("userId");

ALTER TABLE "Entitlement" ADD CONSTRAINT "Entitlement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
