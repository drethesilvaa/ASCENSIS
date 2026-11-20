-- Friends tagged on a logged session; accepting copies it into their own log.
CREATE TYPE "ActivityTagStatus" AS ENUM ('pending', 'accepted', 'declined');

CREATE TABLE "ActivityTag" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "taggerId" UUID NOT NULL,
    "taggedUserId" UUID NOT NULL,
    "status" "ActivityTagStatus" NOT NULL DEFAULT 'pending',
    "copyActivityId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "ActivityTag_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ActivityTag_activityId_taggedUserId_key" ON "ActivityTag"("activityId", "taggedUserId");
CREATE INDEX "ActivityTag_taggedUserId_status_idx" ON "ActivityTag"("taggedUserId", "status");
CREATE INDEX "ActivityTag_copyActivityId_idx" ON "ActivityTag"("copyActivityId");

ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_copyActivityId_fkey" FOREIGN KEY ("copyActivityId") REFERENCES "Activity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_taggerId_fkey" FOREIGN KEY ("taggerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityTag" ADD CONSTRAINT "ActivityTag_taggedUserId_fkey" FOREIGN KEY ("taggedUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Friends' kudos on a session: one emoji per friend per session.
CREATE TABLE "ActivityReaction" (
    "activityId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActivityReaction_pkey" PRIMARY KEY ("activityId","userId")
);

CREATE INDEX "ActivityReaction_userId_idx" ON "ActivityReaction"("userId");

ALTER TABLE "ActivityReaction" ADD CONSTRAINT "ActivityReaction_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ActivityReaction" ADD CONSTRAINT "ActivityReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
