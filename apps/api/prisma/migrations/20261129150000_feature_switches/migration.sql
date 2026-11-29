-- Server-side kill switches (additive: no row means the area is on).
CREATE TABLE "FeatureSwitch" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "message" TEXT,
    "updatedBy" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeatureSwitch_pkey" PRIMARY KEY ("key")
);
