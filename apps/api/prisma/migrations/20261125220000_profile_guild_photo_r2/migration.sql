-- Profile and guild photos move to Cloudflare R2 too: bytes become optional and the object key is stored.
ALTER TABLE "ProfilePhoto" ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "ProfilePhoto" ADD COLUMN "storageKey" TEXT;
CREATE UNIQUE INDEX "ProfilePhoto_storageKey_key" ON "ProfilePhoto"("storageKey");

ALTER TABLE "GuildPhoto" ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "GuildPhoto" ADD COLUMN "storageKey" TEXT;
CREATE UNIQUE INDEX "GuildPhoto_storageKey_key" ON "GuildPhoto"("storageKey");
