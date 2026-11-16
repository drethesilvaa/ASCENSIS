-- A climber may belong to several guilds: membership is keyed by (user, guild).
ALTER TABLE "GuildMember" DROP CONSTRAINT "GuildMember_pkey";
ALTER TABLE "GuildMember" ADD CONSTRAINT "GuildMember_pkey" PRIMARY KEY ("userId", "guildId");
CREATE INDEX "GuildMember_userId_idx" ON "GuildMember"("userId");
