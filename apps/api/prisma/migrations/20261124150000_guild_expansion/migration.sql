-- Guilds grow a weekly loop: sized goals, streaks, leagues, duels, group sessions, cheers, join requests and a feed.
-- CreateEnum
CREATE TYPE "GuildDuelStatus" AS ENUM ('pending', 'active', 'declined', 'cancelled', 'completed');

-- AlterEnum
ALTER TYPE "XpSource" ADD VALUE 'guild';

-- AlterTable
ALTER TABLE "Guild" ADD COLUMN     "bestStreakWeeks" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "chatUrl" TEXT,
ADD COLUMN     "country" TEXT,
ADD COLUMN     "focus" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "frame" TEXT NOT NULL DEFAULT 'plain',
ADD COLUMN     "goalKeys" TEXT[] DEFAULT ARRAY['guild_forty_sessions', 'guild_shared_road']::TEXT[],
ADD COLUMN     "language" TEXT,
ADD COLUMN     "leagueTier" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "nextGoalKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "nextGoalsFrom" TEXT,
ADD COLUMN     "organisationId" UUID,
ADD COLUMN     "pinnedAt" TIMESTAMP(3),
ADD COLUMN     "pinnedMessage" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "streakWeeks" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "guildCheers" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "guildFeedVisible" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "GuildJoinRequest" (
    "guildId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildJoinRequest_pkey" PRIMARY KEY ("guildId","userId")
);

-- CreateTable
CREATE TABLE "GuildWeek" (
    "guildId" UUID NOT NULL,
    "weekStart" TEXT NOT NULL,
    "members" INTEGER NOT NULL,
    "trained" INTEGER NOT NULL,
    "xp" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "tier" INTEGER NOT NULL,
    "position" INTEGER,
    "rankedInTier" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT NOT NULL DEFAULT 'stayed',
    "streakKept" BOOLEAN NOT NULL,
    "streakWeeks" INTEGER NOT NULL,
    "trainedUserIds" UUID[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildWeek_pkey" PRIMARY KEY ("guildId","weekStart")
);

-- CreateTable
CREATE TABLE "GuildDuel" (
    "id" UUID NOT NULL,
    "challengerId" UUID NOT NULL,
    "opponentId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "status" "GuildDuelStatus" NOT NULL DEFAULT 'pending',
    "durationDays" INTEGER NOT NULL DEFAULT 7,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "challengerScore" INTEGER NOT NULL DEFAULT 0,
    "opponentScore" INTEGER NOT NULL DEFAULT 0,
    "winnerId" UUID,
    "challengerUserIds" UUID[],
    "opponentUserIds" UUID[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "GuildDuel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuildEvent" (
    "id" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "typeKey" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "durationMin" INTEGER NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuildEventRsvp" (
    "eventId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildEventRsvp_pkey" PRIMARY KEY ("eventId","userId")
);

-- CreateTable
CREATE TABLE "GuildCheer" (
    "id" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "fromId" UUID NOT NULL,
    "toId" UUID NOT NULL,
    "weekStart" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildCheer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuildLog" (
    "id" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "actorId" UUID,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GuildJoinRequest_userId_idx" ON "GuildJoinRequest"("userId");

-- CreateIndex
CREATE INDEX "GuildWeek_weekStart_idx" ON "GuildWeek"("weekStart");

-- CreateIndex
CREATE INDEX "GuildDuel_challengerId_status_idx" ON "GuildDuel"("challengerId", "status");

-- CreateIndex
CREATE INDEX "GuildDuel_opponentId_status_idx" ON "GuildDuel"("opponentId", "status");

-- CreateIndex
CREATE INDEX "GuildDuel_status_endsOn_idx" ON "GuildDuel"("status", "endsOn");

-- CreateIndex
CREATE INDEX "GuildEvent_guildId_startsAt_idx" ON "GuildEvent"("guildId", "startsAt");

-- CreateIndex
CREATE INDEX "GuildEventRsvp_userId_idx" ON "GuildEventRsvp"("userId");

-- CreateIndex
CREATE INDEX "GuildCheer_guildId_fromId_weekStart_idx" ON "GuildCheer"("guildId", "fromId", "weekStart");

-- CreateIndex
CREATE UNIQUE INDEX "GuildCheer_guildId_toId_weekStart_key" ON "GuildCheer"("guildId", "toId", "weekStart");

-- CreateIndex
CREATE INDEX "GuildLog_guildId_createdAt_idx" ON "GuildLog"("guildId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Guild_leagueTier_idx" ON "Guild"("leagueTier");

-- CreateIndex
CREATE INDEX "Guild_organisationId_idx" ON "Guild"("organisationId");

-- AddForeignKey
ALTER TABLE "Guild" ADD CONSTRAINT "Guild_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildJoinRequest" ADD CONSTRAINT "GuildJoinRequest_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildJoinRequest" ADD CONSTRAINT "GuildJoinRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildWeek" ADD CONSTRAINT "GuildWeek_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildDuel" ADD CONSTRAINT "GuildDuel_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildDuel" ADD CONSTRAINT "GuildDuel_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildEvent" ADD CONSTRAINT "GuildEvent_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildEventRsvp" ADD CONSTRAINT "GuildEventRsvp_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "GuildEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildEventRsvp" ADD CONSTRAINT "GuildEventRsvp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildCheer" ADD CONSTRAINT "GuildCheer_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildCheer" ADD CONSTRAINT "GuildCheer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildCheer" ADD CONSTRAINT "GuildCheer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildLog" ADD CONSTRAINT "GuildLog_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

