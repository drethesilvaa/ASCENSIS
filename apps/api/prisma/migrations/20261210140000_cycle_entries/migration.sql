-- Cycle tracking: timed entries inside a day (the hourly agenda). Additive: a new table only.
CREATE TABLE "CycleEntry" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "time" VARCHAR(5) NOT NULL,
    "mood" TEXT,
    "symptoms" TEXT[],
    "note" VARCHAR(280),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CycleEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CycleEntry_userId_date_idx" ON "CycleEntry"("userId", "date");

ALTER TABLE "CycleEntry" ADD CONSTRAINT "CycleEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
