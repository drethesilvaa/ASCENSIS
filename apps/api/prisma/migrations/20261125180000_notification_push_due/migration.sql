-- Pushes held for the athlete's quiet hours.
ALTER TABLE "Notification" ADD COLUMN "pushDueAt" TIMESTAMP(3);
CREATE INDEX "Notification_pushDueAt_idx" ON "Notification"("pushDueAt");
