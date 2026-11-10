-- Contemporary art direction (docs/ART_PIPELINE.md): the four medieval outfit
-- options were replaced. Rewrite stored character appearances to the new keys.
-- Data-only migration; the schema is unchanged.
UPDATE "Character"
SET "appearance" = jsonb_set(
  "appearance",
  '{outfit}',
  to_jsonb(CASE "appearance"->>'outfit'
    WHEN 'wayfarer' THEN 'trail'
    WHEN 'warden' THEN 'training'
    WHEN 'courier' THEN 'city'
    WHEN 'adept' THEN 'studio'
  END)
)
WHERE "appearance"->>'outfit' IN ('wayfarer', 'warden', 'courier', 'adept');
