-- Event photos move to Cloudflare R2: the bytes column becomes optional and the object key is stored.
ALTER TABLE "ActivityPhoto" ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "ActivityPhoto" ADD COLUMN "storageKey" TEXT;
CREATE UNIQUE INDEX "ActivityPhoto_storageKey_key" ON "ActivityPhoto"("storageKey");
