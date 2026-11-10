-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('male', 'female', 'unspecified');

-- CreateEnum
CREATE TYPE "ActivitySource" AS ENUM ('manual', 'apple_health', 'health_connect', 'wearable');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('accepted', 'flagged', 'rejected', 'duplicate');

-- CreateEnum
CREATE TYPE "EvidenceSource" AS ENUM ('verified_competition', 'standardized_test', 'wearable_import', 'workout_record', 'manual_activity', 'self_reported');

-- CreateEnum
CREATE TYPE "EvidenceStatus" AS ENUM ('pending', 'accepted', 'flagged', 'rejected', 'verified');

-- CreateEnum
CREATE TYPE "MilestoneVerification" AS ENUM ('self_reported', 'pending', 'verified');

-- CreateEnum
CREATE TYPE "XpSource" AS ENUM ('activity', 'habit', 'quest', 'assessment', 'record', 'milestone', 'achievement', 'challenge', 'rivalry');

-- CreateEnum
CREATE TYPE "QuestStatus" AS ENUM ('active', 'completed', 'claimed', 'expired');

-- CreateEnum
CREATE TYPE "GuildRole" AS ENUM ('leader', 'officer', 'member');

-- CreateEnum
CREATE TYPE "FriendshipStatus" AS ENUM ('pending', 'accepted', 'declined');

-- CreateEnum
CREATE TYPE "RivalryStatus" AS ENUM ('pending', 'active', 'declined', 'cancelled', 'completed');

-- CreateEnum
CREATE TYPE "ChallengeScope" AS ENUM ('individual', 'friends', 'guild', 'community');

-- CreateEnum
CREATE TYPE "ChallengeEntryStatus" AS ENUM ('invited', 'joined', 'completed');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'USER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "familyId" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Profile" (
    "userId" UUID NOT NULL,
    "displayName" TEXT NOT NULL,
    "sex" "Sex" NOT NULL DEFAULT 'unspecified',
    "birthYear" INTEGER,
    "heightCm" DOUBLE PRECISION,
    "bodyweightKg" DOUBLE PRECISION,
    "utcOffsetMinutes" INTEGER NOT NULL DEFAULT 0,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "units" TEXT NOT NULL DEFAULT 'metric',
    "leaderboardVisible" BOOLEAN NOT NULL DEFAULT true,
    "onboardedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "UserDiscipline" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "disciplineKey" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "declaredYears" DOUBLE PRECISION,
    "origin" TEXT NOT NULL DEFAULT 'declared',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserDiscipline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Character" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "raceKey" TEXT NOT NULL DEFAULT 'human',
    "classKey" TEXT,
    "title" TEXT,
    "appearance" JSONB NOT NULL,
    "universeKey" TEXT NOT NULL DEFAULT 'common_realm',
    "level" INTEGER NOT NULL DEFAULT 1,
    "totalXp" INTEGER NOT NULL DEFAULT 0,
    "rankKey" TEXT NOT NULL DEFAULT 'dormant',
    "rankTier" INTEGER NOT NULL DEFAULT 1,
    "bracketKey" TEXT NOT NULL DEFAULT 'foothills',
    "overallPower" INTEGER NOT NULL DEFAULT 0,
    "physicalPower" INTEGER NOT NULL DEFAULT 0,
    "rankPower" INTEGER NOT NULL DEFAULT 0,
    "powerConfidence" TEXT NOT NULL DEFAULT 'none',
    "potentialScore" INTEGER NOT NULL DEFAULT 0,
    "ascentRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "snapshot" JSONB,
    "engineVersion" TEXT,
    "calculatedAt" TIMESTAMP(3),
    "lastEvolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Character_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvolutionHistory" (
    "id" UUID NOT NULL,
    "characterId" UUID NOT NULL,
    "fromRaceKey" TEXT NOT NULL,
    "toRaceKey" TEXT NOT NULL,
    "reattunement" BOOLEAN NOT NULL DEFAULT false,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvolutionHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RankHistory" (
    "id" UUID NOT NULL,
    "characterId" UUID NOT NULL,
    "rankKey" TEXT NOT NULL,
    "tier" INTEGER NOT NULL,
    "rankPower" INTEGER NOT NULL,
    "achievedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "RankHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassHistory" (
    "id" UUID NOT NULL,
    "characterId" UUID NOT NULL,
    "classKey" TEXT NOT NULL,
    "affinity" DOUBLE PRECISION NOT NULL,
    "selectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "ClassHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Activity" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "typeKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "disciplineKey" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "localDate" TEXT NOT NULL,
    "utcOffsetMinutes" INTEGER NOT NULL DEFAULT 0,
    "source" "ActivitySource" NOT NULL DEFAULT 'manual',
    "sourceApp" TEXT,
    "sourceDevice" TEXT,
    "externalId" TEXT,
    "metrics" JSONB NOT NULL,
    "notes" TEXT,
    "status" "ActivityStatus" NOT NULL DEFAULT 'accepted',
    "validationIssues" JSONB,
    "duplicateOfId" UUID,
    "editedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivitySet" (
    "id" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "exerciseKey" TEXT NOT NULL,
    "reps" INTEGER NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "holdSec" INTEGER,
    "rpe" DOUBLE PRECISION,
    "restSec" INTEGER,
    "isWarmup" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ActivitySet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "activityId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "better" TEXT NOT NULL,
    "achievedAt" TIMESTAMP(3) NOT NULL,
    "localDate" TEXT NOT NULL,
    "isRecord" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RecordEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "typeKey" TEXT NOT NULL,
    "disciplineKey" TEXT,
    "rawValue" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "normalizedValue" DOUBLE PRECISION,
    "score" DOUBLE PRECISION NOT NULL,
    "measuredAt" TIMESTAMP(3) NOT NULL,
    "localDate" TEXT NOT NULL,
    "source" "EvidenceSource" NOT NULL,
    "status" "EvidenceStatus" NOT NULL,
    "bodyweightKg" DOUBLE PRECISION,
    "activityId" UUID,
    "milestoneId" UUID,
    "externalId" TEXT,
    "note" TEXT,
    "issues" JSONB,
    "engineVersion" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Milestone" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "disciplineKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "data" JSONB,
    "achievedAt" TIMESTAMP(3) NOT NULL,
    "verification" "MilestoneVerification" NOT NULL DEFAULT 'self_reported',
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Milestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReassessmentRequest" (
    "userId" UUID NOT NULL,
    "attributeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReassessmentRequest_pkey" PRIMARY KEY ("userId","attributeKey")
);

-- CreateTable
CREATE TABLE "AttributeState" (
    "userId" UUID NOT NULL,
    "attributeKey" TEXT NOT NULL,
    "layer" TEXT NOT NULL,
    "disciplineKey" TEXT,
    "current" DOUBLE PRECISION,
    "peak" DOUBLE PRECISION,
    "peakAt" TIMESTAMP(3),
    "masteryHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "masteryUnit" TEXT NOT NULL DEFAULT 'hours',
    "masteryTier" TEXT NOT NULL DEFAULT 'Untested',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "confidenceLevel" TEXT NOT NULL DEFAULT 'none',
    "freshness" TEXT NOT NULL DEFAULT 'none',
    "needsReassessment" BOOLEAN NOT NULL DEFAULT false,
    "lastEvidenceAt" TIMESTAMP(3),
    "coverage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "effective" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "detail" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributeState_pkey" PRIMARY KEY ("userId","attributeKey")
);

-- CreateTable
CREATE TABLE "AttributeSnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "attributeKey" TEXT NOT NULL,
    "current" DOUBLE PRECISION,
    "peak" DOUBLE PRECISION,
    "confidence" DOUBLE PRECISION NOT NULL,
    "confidenceLevel" TEXT NOT NULL,
    "masteryHours" DOUBLE PRECISION NOT NULL,
    "runId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttributeSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpecializationRating" (
    "userId" UUID NOT NULL,
    "disciplineKey" TEXT NOT NULL,
    "power" INTEGER NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "confidenceLevel" TEXT NOT NULL,
    "masteryHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "masteryTier" TEXT NOT NULL DEFAULT 'Untested',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpecializationRating_pkey" PRIMARY KEY ("userId","disciplineKey")
);

-- CreateTable
CREATE TABLE "PowerSnapshot" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "overall" INTEGER NOT NULL,
    "physical" INTEGER NOT NULL,
    "rankPower" INTEGER NOT NULL,
    "overallIndex" DOUBLE PRECISION NOT NULL,
    "specializations" JSONB NOT NULL,
    "breakdown" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "formulaVersion" TEXT NOT NULL,
    "runId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PowerSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalculationRun" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "trigger" TEXT NOT NULL,
    "triggerRef" TEXT,
    "engineVersion" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalculationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "XpEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "sourceType" "XpSource" NOT NULL,
    "sourceId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "detail" JSONB,
    "rulesVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "XpEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressionEvent" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "seenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestDefinition" (
    "key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "lore" TEXT,
    "objective" JSONB NOT NULL,
    "reward" JSONB NOT NULL,
    "minLevel" INTEGER NOT NULL DEFAULT 1,
    "disciplineKey" TEXT,
    "rediscoveryOnly" BOOLEAN NOT NULL DEFAULT false,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QuestDefinition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "UserQuest" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "questKey" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "status" "QuestStatus" NOT NULL DEFAULT 'active',
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "target" DOUBLE PRECISION NOT NULL,
    "windowStart" TEXT NOT NULL,
    "windowEnd" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserQuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectiveContribution" (
    "id" UUID NOT NULL,
    "scope" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "questKey" TEXT NOT NULL,
    "periodKey" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectiveContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AchievementDefinition" (
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "icon" TEXT NOT NULL,
    "condition" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AchievementDefinition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "UserAchievement" (
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAchievement_pkey" PRIMARY KEY ("userId","key")
);

-- CreateTable
CREATE TABLE "Guild" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "emblem" JSONB NOT NULL,
    "leaderId" UUID NOT NULL,
    "universeKey" TEXT NOT NULL DEFAULT 'common_realm',
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "inviteCode" TEXT NOT NULL,
    "bankedXp" INTEGER NOT NULL DEFAULT 0,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Guild_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuildMember" (
    "userId" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "role" "GuildRole" NOT NULL DEFAULT 'member',
    "contributionXp" INTEGER NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joinedLocalOn" TEXT NOT NULL,

    CONSTRAINT "GuildMember_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Friendship" (
    "id" UUID NOT NULL,
    "requesterId" UUID NOT NULL,
    "addresseeId" UUID NOT NULL,
    "status" "FriendshipStatus" NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),

    CONSTRAINT "Friendship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rivalry" (
    "id" UUID NOT NULL,
    "challengerId" UUID NOT NULL,
    "opponentId" UUID NOT NULL,
    "metric" TEXT NOT NULL,
    "disciplineKey" TEXT,
    "durationDays" INTEGER NOT NULL,
    "message" TEXT,
    "status" "RivalryStatus" NOT NULL DEFAULT 'pending',
    "startsOn" TEXT,
    "endsOn" TEXT,
    "baseline" JSONB,
    "challengerScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "opponentScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "winnerId" UUID,
    "narrative" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Rivalry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" UUID NOT NULL,
    "scope" "ChallengeScope" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "objective" JSONB NOT NULL,
    "creatorId" UUID,
    "guildId" UUID,
    "universeKey" TEXT,
    "startsOn" TEXT NOT NULL,
    "endsOn" TEXT NOT NULL,
    "rewardXp" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeParticipant" (
    "challengeId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "status" "ChallengeEntryStatus" NOT NULL DEFAULT 'joined',
    "progress" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ChallengeParticipant_pkey" PRIMARY KEY ("challengeId","userId")
);

-- CreateTable
CREATE TABLE "Universe" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "disciplineKeys" JSONB,
    "defaultMetric" TEXT NOT NULL,
    "palette" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Universe_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Hero" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "epithet" TEXT NOT NULL,
    "archetype" TEXT NOT NULL,
    "raceKey" TEXT NOT NULL,
    "classKey" TEXT NOT NULL,
    "rankKey" TEXT NOT NULL,
    "lore" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "attributes" JSONB NOT NULL,
    "disciplineKey" TEXT,
    "palette" JSONB NOT NULL,
    "art" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Hero_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "LoreEntry" (
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "body" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "unlock" JSONB,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoreEntry_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "readAt" TIMESTAMP(3),
    "pushedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreference" (
    "userId" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "inApp" BOOLEAN NOT NULL DEFAULT true,
    "push" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("userId","category")
);

-- CreateTable
CREATE TABLE "PushToken" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HealthConnection" (
    "userId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'connected',
    "scopes" JSONB,
    "lastSyncAt" TIMESTAMP(3),
    "lastSummary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthConnection_pkey" PRIMARY KEY ("userId","provider")
);

-- CreateTable
CREATE TABLE "SyncBatch" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "received" INTEGER NOT NULL,
    "imported" INTEGER NOT NULL,
    "duplicates" INTEGER NOT NULL,
    "flagged" INTEGER NOT NULL,
    "rejected" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncBatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");

-- CreateIndex
CREATE UNIQUE INDEX "UserDiscipline_userId_disciplineKey_key" ON "UserDiscipline"("userId", "disciplineKey");

-- CreateIndex
CREATE UNIQUE INDEX "Character_userId_key" ON "Character"("userId");

-- CreateIndex
CREATE INDEX "Character_bracketKey_overallPower_idx" ON "Character"("bracketKey", "overallPower" DESC);

-- CreateIndex
CREATE INDEX "Character_ascentRate_idx" ON "Character"("ascentRate" DESC);

-- CreateIndex
CREATE INDEX "Character_name_idx" ON "Character"("name");

-- CreateIndex
CREATE INDEX "EvolutionHistory_characterId_createdAt_idx" ON "EvolutionHistory"("characterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RankHistory_characterId_rankKey_key" ON "RankHistory"("characterId", "rankKey");

-- CreateIndex
CREATE INDEX "ClassHistory_characterId_selectedAt_idx" ON "ClassHistory"("characterId", "selectedAt");

-- CreateIndex
CREATE INDEX "Activity_userId_localDate_idx" ON "Activity"("userId", "localDate");

-- CreateIndex
CREATE INDEX "Activity_userId_startedAt_idx" ON "Activity"("userId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "Activity_userId_typeKey_startedAt_idx" ON "Activity"("userId", "typeKey", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_userId_source_externalId_key" ON "Activity"("userId", "source", "externalId");

-- CreateIndex
CREATE INDEX "ActivitySet_activityId_position_idx" ON "ActivitySet"("activityId", "position");

-- CreateIndex
CREATE INDEX "ActivitySet_exerciseKey_idx" ON "ActivitySet"("exerciseKey");

-- CreateIndex
CREATE INDEX "RecordEntry_userId_key_achievedAt_idx" ON "RecordEntry"("userId", "key", "achievedAt");

-- CreateIndex
CREATE INDEX "RecordEntry_userId_isRecord_achievedAt_idx" ON "RecordEntry"("userId", "isRecord", "achievedAt");

-- CreateIndex
CREATE INDEX "Assessment_userId_typeKey_measuredAt_idx" ON "Assessment"("userId", "typeKey", "measuredAt");

-- CreateIndex
CREATE INDEX "Assessment_userId_deletedAt_idx" ON "Assessment"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "Assessment_activityId_idx" ON "Assessment"("activityId");

-- CreateIndex
CREATE UNIQUE INDEX "Assessment_userId_externalId_key" ON "Assessment"("userId", "externalId");

-- CreateIndex
CREATE INDEX "Milestone_userId_disciplineKey_idx" ON "Milestone"("userId", "disciplineKey");

-- CreateIndex
CREATE INDEX "AttributeSnapshot_userId_attributeKey_createdAt_idx" ON "AttributeSnapshot"("userId", "attributeKey", "createdAt");

-- CreateIndex
CREATE INDEX "SpecializationRating_disciplineKey_power_idx" ON "SpecializationRating"("disciplineKey", "power" DESC);

-- CreateIndex
CREATE INDEX "SpecializationRating_disciplineKey_masteryHours_idx" ON "SpecializationRating"("disciplineKey", "masteryHours" DESC);

-- CreateIndex
CREATE INDEX "PowerSnapshot_userId_createdAt_idx" ON "PowerSnapshot"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "CalculationRun_userId_createdAt_idx" ON "CalculationRun"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "XpEntry_userId_localDate_idx" ON "XpEntry"("userId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "XpEntry_userId_sourceType_sourceId_key" ON "XpEntry"("userId", "sourceType", "sourceId");

-- CreateIndex
CREATE INDEX "ProgressionEvent_userId_createdAt_idx" ON "ProgressionEvent"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ProgressionEvent_userId_seenAt_idx" ON "ProgressionEvent"("userId", "seenAt");

-- CreateIndex
CREATE INDEX "QuestDefinition_category_active_idx" ON "QuestDefinition"("category", "active");

-- CreateIndex
CREATE INDEX "UserQuest_userId_status_idx" ON "UserQuest"("userId", "status");

-- CreateIndex
CREATE INDEX "UserQuest_userId_windowEnd_idx" ON "UserQuest"("userId", "windowEnd");

-- CreateIndex
CREATE UNIQUE INDEX "UserQuest_userId_questKey_periodKey_key" ON "UserQuest"("userId", "questKey", "periodKey");

-- CreateIndex
CREATE INDEX "CollectiveContribution_scope_scopeId_questKey_periodKey_idx" ON "CollectiveContribution"("scope", "scopeId", "questKey", "periodKey");

-- CreateIndex
CREATE UNIQUE INDEX "CollectiveContribution_scope_scopeId_questKey_periodKey_use_key" ON "CollectiveContribution"("scope", "scopeId", "questKey", "periodKey", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Guild_name_key" ON "Guild"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Guild_tag_key" ON "Guild"("tag");

-- CreateIndex
CREATE UNIQUE INDEX "Guild_inviteCode_key" ON "Guild"("inviteCode");

-- CreateIndex
CREATE INDEX "Guild_xp_idx" ON "Guild"("xp" DESC);

-- CreateIndex
CREATE INDEX "GuildMember_guildId_idx" ON "GuildMember"("guildId");

-- CreateIndex
CREATE INDEX "Friendship_addresseeId_status_idx" ON "Friendship"("addresseeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Friendship_requesterId_addresseeId_key" ON "Friendship"("requesterId", "addresseeId");

-- CreateIndex
CREATE INDEX "Rivalry_challengerId_status_idx" ON "Rivalry"("challengerId", "status");

-- CreateIndex
CREATE INDEX "Rivalry_opponentId_status_idx" ON "Rivalry"("opponentId", "status");

-- CreateIndex
CREATE INDEX "Rivalry_status_endsOn_idx" ON "Rivalry"("status", "endsOn");

-- CreateIndex
CREATE INDEX "Challenge_scope_endsOn_idx" ON "Challenge"("scope", "endsOn");

-- CreateIndex
CREATE INDEX "Challenge_guildId_idx" ON "Challenge"("guildId");

-- CreateIndex
CREATE INDEX "ChallengeParticipant_userId_status_idx" ON "ChallengeParticipant"("userId", "status");

-- CreateIndex
CREATE INDEX "LoreEntry_kind_order_idx" ON "LoreEntry"("kind", "order");

-- CreateIndex
CREATE INDEX "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushToken_token_key" ON "PushToken"("token");

-- CreateIndex
CREATE INDEX "PushToken_userId_idx" ON "PushToken"("userId");

-- CreateIndex
CREATE INDEX "SyncBatch_userId_createdAt_idx" ON "SyncBatch"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Profile" ADD CONSTRAINT "Profile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserDiscipline" ADD CONSTRAINT "UserDiscipline_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvolutionHistory" ADD CONSTRAINT "EvolutionHistory_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RankHistory" ADD CONSTRAINT "RankHistory_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassHistory" ADD CONSTRAINT "ClassHistory_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActivitySet" ADD CONSTRAINT "ActivitySet_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordEntry" ADD CONSTRAINT "RecordEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordEntry" ADD CONSTRAINT "RecordEntry_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "Activity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Milestone" ADD CONSTRAINT "Milestone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReassessmentRequest" ADD CONSTRAINT "ReassessmentRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeState" ADD CONSTRAINT "AttributeState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeSnapshot" ADD CONSTRAINT "AttributeSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeSnapshot" ADD CONSTRAINT "AttributeSnapshot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CalculationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpecializationRating" ADD CONSTRAINT "SpecializationRating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PowerSnapshot" ADD CONSTRAINT "PowerSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PowerSnapshot" ADD CONSTRAINT "PowerSnapshot_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CalculationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalculationRun" ADD CONSTRAINT "CalculationRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "XpEntry" ADD CONSTRAINT "XpEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressionEvent" ADD CONSTRAINT "ProgressionEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserQuest" ADD CONSTRAINT "UserQuest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserQuest" ADD CONSTRAINT "UserQuest_questKey_fkey" FOREIGN KEY ("questKey") REFERENCES "QuestDefinition"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectiveContribution" ADD CONSTRAINT "CollectiveContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAchievement" ADD CONSTRAINT "UserAchievement_key_fkey" FOREIGN KEY ("key") REFERENCES "AchievementDefinition"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildMember" ADD CONSTRAINT "GuildMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildMember" ADD CONSTRAINT "GuildMember_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Friendship" ADD CONSTRAINT "Friendship_addresseeId_fkey" FOREIGN KEY ("addresseeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rivalry" ADD CONSTRAINT "Rivalry_challengerId_fkey" FOREIGN KEY ("challengerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rivalry" ADD CONSTRAINT "Rivalry_opponentId_fkey" FOREIGN KEY ("opponentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challenge" ADD CONSTRAINT "Challenge_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipant" ADD CONSTRAINT "ChallengeParticipant_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipant" ADD CONSTRAINT "ChallengeParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushToken" ADD CONSTRAINT "PushToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HealthConnection" ADD CONSTRAINT "HealthConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncBatch" ADD CONSTRAINT "SyncBatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
