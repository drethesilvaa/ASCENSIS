-- Strava's Health Connect export writes its "Football" (soccer) as FOOTBALL_AMERICAN, which Ascensis
-- has no type for, so those sessions were imported as "other sport" labelled "football american".
-- Re-type them as football. The engine version bump makes every athlete recalculate, so XP, mastery
-- and records follow on their next open.
UPDATE "Activity"
SET "typeKey" = 'football',
    "category" = 'sport',
    "disciplineKey" = 'football',
    "metrics" = "metrics" - 'label'
WHERE "source" = 'health_connect'
  AND "sourceApp" = 'com.strava'
  AND "typeKey" = 'other_sport'
  AND lower("metrics"->>'label') = 'football american';
