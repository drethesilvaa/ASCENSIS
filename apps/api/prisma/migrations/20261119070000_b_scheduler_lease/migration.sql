CREATE TABLE "SchedulerLease" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "owner" TEXT,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SchedulerLease_pkey" PRIMARY KEY ("id")
);
