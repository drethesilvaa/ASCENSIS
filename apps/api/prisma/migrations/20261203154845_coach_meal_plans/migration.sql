-- CreateTable
CREATE TABLE "CoachMealPlan" (
    "id" UUID NOT NULL,
    "coachId" UUID NOT NULL,
    "athleteId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "targets" JSONB NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "editedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CoachMealPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoachMeal" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "dayType" TEXT NOT NULL DEFAULT 'any',
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "time" TEXT,
    "alternatives" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "CoachMeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CoachMealPlan_coachId_athleteId_active_idx" ON "CoachMealPlan"("coachId", "athleteId", "active");

-- CreateIndex
CREATE INDEX "CoachMealPlan_athleteId_active_idx" ON "CoachMealPlan"("athleteId", "active");

-- CreateIndex
CREATE INDEX "CoachMeal_planId_dayType_order_idx" ON "CoachMeal"("planId", "dayType", "order");

-- AddForeignKey
ALTER TABLE "CoachMealPlan" ADD CONSTRAINT "CoachMealPlan_coachId_fkey" FOREIGN KEY ("coachId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMealPlan" ADD CONSTRAINT "CoachMealPlan_athleteId_fkey" FOREIGN KEY ("athleteId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CoachMeal" ADD CONSTRAINT "CoachMeal_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CoachMealPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
