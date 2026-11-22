-- GPS routes of imported outdoor sessions, and the friend-sharing switch for them (off by default).
ALTER TABLE "Profile" ADD COLUMN "publicActivityRoutes" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ActivityRoute" (
    "activityId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "polyline" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityRoute_pkey" PRIMARY KEY ("activityId")
);

CREATE INDEX "ActivityRoute_userId_idx" ON "ActivityRoute"("userId");

ALTER TABLE "ActivityRoute" ADD CONSTRAINT "ActivityRoute_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
