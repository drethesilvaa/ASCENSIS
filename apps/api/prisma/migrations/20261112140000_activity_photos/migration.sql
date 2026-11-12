ALTER TABLE "Profile" ADD COLUMN "publicActivityPhotos" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "ActivityPhoto" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "data" BYTEA NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActivityPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ActivityPhoto_userId_createdAt_idx" ON "ActivityPhoto"("userId", "createdAt" DESC);
CREATE INDEX "ActivityPhoto_activityId_createdAt_idx" ON "ActivityPhoto"("activityId", "createdAt");
ALTER TABLE "ActivityPhoto" ADD CONSTRAINT "ActivityPhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityPhoto" ADD CONSTRAINT "ActivityPhoto_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
