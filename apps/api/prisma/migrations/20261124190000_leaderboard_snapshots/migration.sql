-- Leaderboard movement: each athlete's position on a board, once per week (first view).

-- CreateTable
CREATE TABLE "LeaderboardSnapshot" (
    "userId" UUID NOT NULL,
    "boardKey" TEXT NOT NULL,
    "weekStart" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaderboardSnapshot_pkey" PRIMARY KEY ("userId","boardKey","weekStart")
);

-- AddForeignKey
ALTER TABLE "LeaderboardSnapshot" ADD CONSTRAINT "LeaderboardSnapshot_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
