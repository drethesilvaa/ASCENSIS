-- Games: math sprint scores, daily puzzles, hints, checked move logs and offline play.
ALTER TABLE "GameResult" ADD COLUMN "score" INTEGER;
ALTER TABLE "GameResult" ADD COLUMN "wrong" INTEGER;
ALTER TABLE "GameResult" ADD COLUMN "dailyDate" TEXT;
ALTER TABLE "GameResult" ADD COLUMN "hints" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "GameResult" ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GameResult" ADD COLUMN "moves" JSONB;
ALTER TABLE "GameResult" ADD COLUMN "playedAt" TIMESTAMP(3);

CREATE INDEX "GameResult_gameKey_dailyDate_idx" ON "GameResult"("gameKey", "dailyDate");
