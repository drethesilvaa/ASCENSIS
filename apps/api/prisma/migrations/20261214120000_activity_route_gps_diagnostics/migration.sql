-- AlterTable (additive): GPS diagnostics of a live phone session, to explain a distance that looks short.
ALTER TABLE "ActivityRoute" ADD COLUMN "gpsDiagnostics" JSONB;
