-- Creator club home: club profile and photo, opt-in leaderboard, organiser posts, challenge prizes and the ending reminder.
-- AlterTable
ALTER TABLE "Challenge" ADD COLUMN     "endingNudgeAt" TIMESTAMP(3),
ADD COLUMN     "prize" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "Organisation" ADD COLUMN     "accentColor" TEXT,
ADD COLUMN     "bio" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "links" JSONB,
ADD COLUMN     "photoId" UUID;

-- AlterTable
ALTER TABLE "OrganisationChallengeTemplate" ADD COLUMN     "prize" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "OrganisationMember" ADD COLUMN     "showOnLeaderboard" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OrganisationPhoto" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "data" BYTEA,
    "storageKey" TEXT,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganisationPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganisationPost" (
    "id" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganisationPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganisationPostReaction" (
    "postId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganisationPostReaction_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrganisationPhoto_organisationId_key" ON "OrganisationPhoto"("organisationId");

-- CreateIndex
CREATE UNIQUE INDEX "OrganisationPhoto_storageKey_key" ON "OrganisationPhoto"("storageKey");

-- CreateIndex
CREATE INDEX "OrganisationPost_organisationId_pinned_createdAt_idx" ON "OrganisationPost"("organisationId", "pinned", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "OrganisationPhoto" ADD CONSTRAINT "OrganisationPhoto_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationPost" ADD CONSTRAINT "OrganisationPost_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationPost" ADD CONSTRAINT "OrganisationPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationPostReaction" ADD CONSTRAINT "OrganisationPostReaction_postId_fkey" FOREIGN KEY ("postId") REFERENCES "OrganisationPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganisationPostReaction" ADD CONSTRAINT "OrganisationPostReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
