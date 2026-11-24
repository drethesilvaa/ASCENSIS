-- Guild leaders and officers can upload a photo, shown inside the banner frame instead of the sigil.
-- AlterTable
ALTER TABLE "Guild" ADD COLUMN     "photoId" UUID;

-- CreateTable
CREATE TABLE "GuildPhoto" (
    "id" UUID NOT NULL,
    "guildId" UUID NOT NULL,
    "data" BYTEA NOT NULL,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuildPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuildPhoto_guildId_key" ON "GuildPhoto"("guildId");

-- AddForeignKey
ALTER TABLE "GuildPhoto" ADD CONSTRAINT "GuildPhoto_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
