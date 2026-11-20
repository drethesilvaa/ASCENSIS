-- Accepted friends can see a list of recent fitness and sport events on the profile.
ALTER TABLE "Profile" ADD COLUMN "publicRecentActivities" BOOLEAN NOT NULL DEFAULT true;
