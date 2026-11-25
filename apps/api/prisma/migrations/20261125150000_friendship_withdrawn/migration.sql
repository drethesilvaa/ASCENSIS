-- A declined friend request its sender cancelled: hidden from them, but kept so the cooldown still applies.

-- AlterTable
ALTER TABLE "Friendship" ADD COLUMN "withdrawn" BOOLEAN NOT NULL DEFAULT false;
