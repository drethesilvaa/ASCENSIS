-- A: activities uploaded from a file (CSV history, edition transfer). Trusted like manual entries.
ALTER TYPE "ActivitySource" ADD VALUE 'import' AFTER 'manual';
