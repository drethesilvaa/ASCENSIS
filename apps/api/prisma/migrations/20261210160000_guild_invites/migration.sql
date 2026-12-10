-- CreateTable
CREATE TABLE "GuildInvite" (
    "id" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "inviterId" UUID NOT NULL,
    "inviteeId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GuildInvite_inviteeId_idx" ON "GuildInvite"("inviteeId");

-- CreateIndex
CREATE INDEX "GuildInvite_inviterId_idx" ON "GuildInvite"("inviterId");

-- CreateIndex
CREATE UNIQUE INDEX "GuildInvite_guildId_inviteeId_key" ON "GuildInvite"("guildId", "inviteeId");

-- AddForeignKey
ALTER TABLE "GuildInvite" ADD CONSTRAINT "GuildInvite_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildInvite" ADD CONSTRAINT "GuildInvite_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuildInvite" ADD CONSTRAINT "GuildInvite_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
