-- Cycle tracking: an optional mood per logged day (happy, calm, tired, low, irritable, anxious).
-- Additive and nullable, so older app builds and API code are unaffected.
ALTER TABLE "CycleDay" ADD COLUMN "mood" TEXT;
