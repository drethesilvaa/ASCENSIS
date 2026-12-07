ALTER TABLE "Profile" ADD COLUMN "inviteTaps" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "Guild" ADD COLUMN "shareTaps" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "FriendInvite" (
    "id" UUID NOT NULL,
    "inviterId" UUID NOT NULL,
    "inviteeId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FriendInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FriendInvite_inviteeId_key" ON "FriendInvite"("inviteeId");

CREATE INDEX "FriendInvite_inviterId_idx" ON "FriendInvite"("inviterId");

ALTER TABLE "FriendInvite" ADD CONSTRAINT "FriendInvite_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FriendInvite" ADD CONSTRAINT "FriendInvite_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
