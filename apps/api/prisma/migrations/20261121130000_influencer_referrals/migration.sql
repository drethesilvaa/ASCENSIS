-- Creator codes. A Referral row is kept when its account is deleted, so the creator keeps the credit.
CREATE TABLE "Influencer" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "reportTokenHash" TEXT NOT NULL,
    "iosTaps" INTEGER NOT NULL DEFAULT 0,
    "androidTaps" INTEGER NOT NULL DEFAULT 0,
    "webTaps" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Influencer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Influencer_code_key" ON "Influencer"("code");
CREATE UNIQUE INDEX "Influencer_reportTokenHash_key" ON "Influencer"("reportTokenHash");

CREATE TABLE "Referral" (
    "id" UUID NOT NULL,
    "influencerId" UUID NOT NULL,
    "userId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "accountCreatedAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "setUpAt" TIMESTAMP(3),
    "firstPaidAt" TIMESTAMP(3),
    "accountDeletedAt" TIMESTAMP(3),
    CONSTRAINT "Referral_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Referral_userId_key" ON "Referral"("userId");
CREATE INDEX "Referral_influencerId_createdAt_idx" ON "Referral"("influencerId", "createdAt");
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_influencerId_fkey" FOREIGN KEY ("influencerId") REFERENCES "Influencer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Referral" ADD CONSTRAINT "Referral_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
