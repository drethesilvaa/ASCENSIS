-- Muscles a custom exercise works, picked by its owner, for the body map.
ALTER TABLE "CustomExercise" ADD COLUMN "muscles" TEXT[] DEFAULT ARRAY[]::TEXT[];
