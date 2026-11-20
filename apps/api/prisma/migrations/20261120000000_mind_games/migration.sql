-- Mind games: puzzles solved in the app feed the Focus trait and game XP.
ALTER TYPE "XpSource" ADD VALUE 'game';

CREATE TABLE "GameResult" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "gameKey" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "puzzle" TEXT NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "localDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GameResult_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GameResult_userId_gameKey_puzzle_key" ON "GameResult"("userId", "gameKey", "puzzle");
CREATE INDEX "GameResult_userId_localDate_idx" ON "GameResult"("userId", "localDate");

ALTER TABLE "GameResult" ADD CONSTRAINT "GameResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
