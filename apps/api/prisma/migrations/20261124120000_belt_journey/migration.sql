-- Current belt per discipline (belt journey). Filled by the progression run.
ALTER TABLE "UserDiscipline" ADD COLUMN "beltKey" TEXT,
ADD COLUMN "beltStripes" INTEGER,
ADD COLUMN "beltSince" TIMESTAMP(3),
ADD COLUMN "beltMarkAt" TIMESTAMP(3),
ADD COLUMN "beltVerified" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "UserDiscipline_disciplineKey_beltKey_idx" ON "UserDiscipline"("disciplineKey", "beltKey");
