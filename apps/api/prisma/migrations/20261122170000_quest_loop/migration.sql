-- Daily swaps, adaptive quest targets, and weekly friend quests.
ALTER TABLE "UserQuest" ADD COLUMN "swappedAt" TIMESTAMP(3);
ALTER TABLE "UserQuest" ADD COLUMN "params" JSONB;

CREATE TABLE "FriendQuestPair" (
    "id" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,
    "questKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FriendQuestPair_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FriendQuestMember" (
    "pairId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "periodKey" TEXT NOT NULL,

    CONSTRAINT "FriendQuestMember_pkey" PRIMARY KEY ("pairId","userId")
);

CREATE INDEX "FriendQuestPair_periodKey_idx" ON "FriendQuestPair"("periodKey");
CREATE UNIQUE INDEX "FriendQuestMember_periodKey_userId_key" ON "FriendQuestMember"("periodKey", "userId");

ALTER TABLE "FriendQuestMember" ADD CONSTRAINT "FriendQuestMember_pairId_fkey" FOREIGN KEY ("pairId") REFERENCES "FriendQuestPair"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FriendQuestMember" ADD CONSTRAINT "FriendQuestMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
