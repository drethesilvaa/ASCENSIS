-- App language per athlete (en | pt), so pushes and emails sent outside a request are in it.

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'en';
