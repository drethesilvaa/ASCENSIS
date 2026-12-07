ALTER TABLE "Profile" ADD COLUMN "inviteSlug" TEXT;

CREATE UNIQUE INDEX "Profile_inviteSlug_key" ON "Profile"("inviteSlug");
