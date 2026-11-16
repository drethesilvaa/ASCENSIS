# Editions

One codebase builds two apps:

| | Fantasy | Reality |
|---|---|---|
| App name | Ascensis | Ascensis Reality |
| Bundle id / package | `com.ascensis.app` | `com.ascensis.reality` |
| Setting | Ilvaren: the Lume, forms, the Concord | Real-world sport |
| Heroes | Fictional legends | Archetypes of elite athletes (no real names) |
| API | `ascensis-api` | `ascensis-reality-api` |
| Database | `ascensis` | `ascensis_reality` |

The rules are identical. Every key (rank, race, class, quest, achievement…)
is the same in both editions, so progression, stored data and the API
contract do not change. Only the words and the seeded content differ.

## Testing locally

```bash
pnpm db:up            # local Postgres

pnpm api:fantasy      # API on :3333, database "ascensis"
pnpm api:reality      # API on :3334, database "ascensis_reality" (created, migrated and seeded on start)

pnpm mobile:fantasy   # Expo dev server for the Fantasy app
pnpm mobile:reality   # Expo dev server for the Reality app
```

Both APIs can run at once. The app's API address comes from
`apps/mobile/.env`: `EXPO_PUBLIC_API_URL` for Fantasy and
`EXPO_PUBLIC_REALITY_API_URL` for Reality. In either one, `{host}` is
replaced with the address of the computer running Expo, so a phone on the
same Wi-Fi reaches a local API.

Switching variant changes the bundle id, so a development build has to be
regenerated for the other variant: `APP_VARIANT=reality npx expo prebuild --clean`.
Expo Go needs no rebuild.

## Where the words live

- `packages/engine/src/edition/reality.ts`: Reality names for ranks, brackets,
  races (athlete profiles), classes, quests and achievements, plus Reality
  heroes, regions and guides.
- `packages/engine/src/edition/index.ts`: `setEdition()`, `editionCopy()` (setting
  sentences the API and engine produce) and `editionContent()` (what gets seeded).
- `apps/mobile/src/edition.ts`: on-screen text for both editions.

Each process runs one edition: the API reads `EDITION`, and the app reads
`APP_VARIANT` through `app.config.ts`. `packages/engine/test/edition.test.ts`
fails if a Reality overlay names an entry that does not exist, or if a
fantasy word appears in Reality text.

## Building and deploying

- **Apps (EAS):** `eas build --profile production` builds Fantasy, and
  `eas build --profile production-reality` builds Reality. The `development-reality`
  and `preview-reality` profiles follow the same pattern. Each has its own update channel.
- **API (Render):** `render.yaml` defines both services. The Reality service seeds its
  content on every start. Render's free plan includes only one free database, so the
  Reality database is on a paid plan in `render.yaml`. Change it if you host that
  database elsewhere.
- Once the Reality API is deployed, set `EXPO_PUBLIC_REALITY_API_URL` to its URL
  (for example `https://ascensis-reality-api.onrender.com/api/v1`) in `apps/mobile/.env`
  and in the EAS environment.
