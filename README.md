# Ascensis

A real-life progression RPG for iOS and Android. What you actually do — training, sport, sleep, recovery — is validated by a server-side progression engine and turned into a character: attributes, power, rank, form and class, inside an original fantasy world (Ilvaren).

This repository is a pnpm monorepo:

| Path | What it is |
| --- | --- |
| `packages/engine` | The progression engine. Pure TypeScript, no I/O. Every rule of the game: validation, scoring, attributes, power, XP, ranks, potential, quests, evolutions. Deterministic and versioned. |
| `apps/api` | The authoritative backend. NestJS 12 + Prisma 7 + PostgreSQL. Owns all progression; clients cannot submit XP, level, rank, power or attribute values. |
| `apps/mobile` | The app. Expo SDK 58 / React Native 0.88, Expo Router, TanStack Query, Reanimated. |
| `docs/` | Architecture, the full progression specification, the art pipeline, API reference, status and limitations. |
| `tools/` | Small scripts (app icon generator). |

> **Production is the Reality edition only.** The API deployed on Render (`ascensis-api`, see `render.yaml`) runs `EDITION=reality` and is the production backend for the Ascensis Reality app (`APP_VARIANT=reality`). The fantasy edition is retired: it is not deployed, and new work targets Reality. The fantasy code paths remain in the codebase but are not maintained.

Start with [docs/STATUS.md](docs/STATUS.md) for what is implemented, how each part was verified, and what is not done.

## Requirements

- Node 22 or newer (developed on Node 24)
- pnpm 11 (`corepack enable` or `npm i -g pnpm`)
- Docker (for the local PostgreSQL)
- For device builds: Xcode (iOS) and/or Android Studio

## Quick start

```bash
pnpm install
```

```bash
cp apps/api/.env.example apps/api/.env
```

Edit `apps/api/.env` and replace the two `JWT_*_SECRET` placeholders (`openssl rand -base64 48`).

```bash
pnpm db:up
```

```bash
pnpm engine:build
```

```bash
pnpm db:migrate
```

```bash
pnpm db:seed
```

For a local Coach demo account with athletes, workouts, a plan, check-ins and food guidance:

```bash
pnpm db:seed:coach
```

The command prints the development login credentials. It is intentionally blocked when `NODE_ENV=production`.

```bash
pnpm api:dev
```

The API listens on `http://localhost:3333/api/v1` (port 3333 by default; change `PORT` in `.env`).

In a second terminal:

```bash
cp apps/mobile/.env.example apps/mobile/.env
```

```bash
pnpm mobile
```

Press `w` for the web preview, or build the native app (needed for Apple Health / Health Connect and push):

```bash
pnpm --filter @ascensis/mobile ios
```

```bash
pnpm --filter @ascensis/mobile android
```

`EXPO_PUBLIC_API_URL` in `apps/mobile/.env` must point at the API as seen from the device: `localhost` for the iOS simulator and web, `10.0.2.2` for the Android emulator, your computer's LAN address for a physical phone.

## Environment variables

### `apps/api/.env`

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | — | PostgreSQL connection string. |
| `JWT_ACCESS_SECRET` | yes | — | Signs access tokens. At least 32 characters. |
| `JWT_REFRESH_SECRET` | yes | — | Signs refresh tokens. Must differ from the access secret in production. |
| `JWT_ACCESS_TTL` | no | `15m` | Access-token lifetime. |
| `JWT_REFRESH_TTL` | no | `30d` | Refresh-token lifetime. |
| `PORT` | no | `3333` | HTTP port. |
| `CORS_ORIGINS` | no | `*` | Comma-separated origins. `*` is refused when `NODE_ENV=production`. |
| `NODE_ENV` | no | `development` | `production` turns on the stricter startup checks. |
| `PUSH_ENABLED` | no | `false` | Send push notifications through the Expo push service. When false, notifications are in-app only. |
| `EXPO_ACCESS_TOKEN` | no | — | Only if "Enhanced Security for Push Notifications" is enabled in the Expo dashboard. |
| `PUSH_DAILY_LIMIT` | no | `4` | Most pushes one account may receive per day. |
| `SENTRY_DSN` | no | — | Sentry DSN for crash reporting. Only unexpected 5xx errors are sent, never request bodies. Off when unset. |
| `TEST_DATABASE_URL` | tests | `…/ascensis_test` | A database on the same server the integration tests can create throwaway databases from. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | no | — | If set, `pnpm db:seed` creates a staff account for the content-management endpoints. |

The API refuses to start if a required variable is missing or invalid, and says which.

### `apps/mobile/.env`

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Base URL of the API, including `/api/v1`. |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | EAS project id, needed only to obtain an Expo push token on a physical device. Without it notifications stay in the in-app inbox. |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry DSN for crash reports (release builds only). Off when unset. |
| `EXPO_PUBLIC_POSTHOG_KEY`, `EXPO_PUBLIC_POSTHOG_HOST` | PostHog analytics, opt-in per user. Off when unset. See [`apps/mobile/README.md`](apps/mobile/README.md). |

## Checks

| Command | What it runs |
| --- | --- |
| `pnpm test` | Engine unit tests and API unit tests. |
| `pnpm test:e2e` | API integration tests against real PostgreSQL. Needs `pnpm db:up`. Each run creates its own throwaway database, applies every migration to it and drops it afterwards. |
| `pnpm typecheck` | TypeScript across all three packages. |
| `pnpm lint` | oxlint (engine, API) and ESLint with the Expo config (mobile). |
| `pnpm --filter @ascensis/api db:validate` | Validates the Prisma schema, migration status, and that the migrated database has no drift from the schema. |

## Documentation

- [docs/STATUS.md](docs/STATUS.md) — implemented features, verification, known limitations, what remains
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — repository audit, decisions, system design, data model, security
- [docs/PROGRESSION.md](docs/PROGRESSION.md) — every formula, coefficient and rule of the game
- [docs/ART_PIPELINE.md](docs/ART_PIPELINE.md) — art direction, asset slots, naming, consistency rules
- [docs/API.md](docs/API.md) — endpoint reference
