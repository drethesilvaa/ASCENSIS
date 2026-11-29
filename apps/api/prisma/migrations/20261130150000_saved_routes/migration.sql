-- Saved routes to run again, and the link from a session to the route it followed (additive).
CREATE TABLE "SavedRoute" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "typeKey" TEXT NOT NULL,
    "polyline" TEXT NOT NULL,
    "distanceM" INTEGER NOT NULL,
    "elevationGainM" INTEGER,
    "sourceActivityId" UUID,
    "fromFriend" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedRoute_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SavedRoute_userId_createdAt_idx" ON "SavedRoute"("userId", "createdAt" DESC);

ALTER TABLE "SavedRoute" ADD CONSTRAINT "SavedRoute_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SavedRoute" ADD CONSTRAINT "SavedRoute_sourceActivityId_fkey" FOREIGN KEY ("sourceActivityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Activity" ADD COLUMN "savedRouteId" UUID;
CREATE INDEX "Activity_savedRouteId_idx" ON "Activity"("savedRouteId");
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_savedRouteId_fkey" FOREIGN KEY ("savedRouteId") REFERENCES "SavedRoute"("id") ON DELETE SET NULL ON UPDATE CASCADE;
