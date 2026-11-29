-- Reports can name one post or photo, and record when staff removed it.
ALTER TABLE "Report" ADD COLUMN "activityId" UUID, ADD COLUMN "photoId" UUID, ADD COLUMN "contentRemovedAt" TIMESTAMP(3);
CREATE INDEX "Report_photoId_idx" ON "Report"("photoId");
