-- Daily reminders: a log so each nudge goes out once per local day, and the live rivalry leader.
ALTER TABLE "Rivalry" ADD COLUMN "leaderId" UUID;

CREATE TABLE "ReminderLog" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReminderLog_userId_kind_localDate_key" ON "ReminderLog"("userId", "kind", "localDate");
CREATE INDEX "ReminderLog_userId_localDate_idx" ON "ReminderLog"("userId", "localDate");

ALTER TABLE "ReminderLog" ADD CONSTRAINT "ReminderLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
