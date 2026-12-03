-- CreateTable
CREATE TABLE "ProgressPhoto" (
    "id" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "takenOn" TEXT NOT NULL,
    "label" TEXT,
    "data" BYTEA,
    "storageKey" TEXT,
    "mimeType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressPhotoShare" (
    "photoId" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "sharedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressPhotoShare_pkey" PRIMARY KEY ("photoId","coachId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProgressPhoto_storageKey_key" ON "ProgressPhoto"("storageKey");

-- CreateIndex
CREATE INDEX "ProgressPhoto_athleteId_takenOn_idx" ON "ProgressPhoto"("athleteId", "takenOn");

-- CreateIndex
CREATE INDEX "ProgressPhotoShare_coachId_idx" ON "ProgressPhotoShare"("coachId");

-- AddForeignKey
ALTER TABLE "ProgressPhoto" ADD CONSTRAINT "ProgressPhoto_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressPhotoShare" ADD CONSTRAINT "ProgressPhotoShare_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "ProgressPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressPhotoShare" ADD CONSTRAINT "ProgressPhotoShare_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
