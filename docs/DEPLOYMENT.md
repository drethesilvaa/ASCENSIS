# Ascensis MVP deployment

This is the path from the repository to a testable iOS and Android MVP.

## Production today: Coolify on a Hetzner server

Production (`https://ascensis-api.svidadev.com`) runs on a Hetzner server (2 vCPU, 4 GB) managed by **Coolify**: Traefik in front, the API built with Nixpacks from `main`, and a Postgres 18 database resource. `render.yaml` and section 1 below are the earlier Render setup and are kept only for reference.

Settings for the API application in Coolify:

| Setting | Value | Why |
| --- | --- | --- |
| Base directory | `/` (the monorepo root) | the API builds the engine package first |
| Build command | `pnpm install --frozen-lockfile && pnpm build` | |
| Pre-deployment command | `pnpm --filter @ascensis/api db:migrate && pnpm --filter @ascensis/api db:seed` | migrations and the (idempotent) content seed run once per deploy, not on every restart |
| Start command | `cd apps/api && node --enable-source-maps --import ./dist/instrument.js dist/main` | runs Node directly; starting through `pnpm` keeps a ~125 MB pnpm process alive for the container's lifetime |
| Port | the `PORT` variable (10000) | |
| Health check | `/api/v1/health` | Coolify keeps the container while this answers. External uptime monitors should use `/api/v1/ready`, which also checks the database and the scheduler. |

Environment variables are the ones listed in `render.yaml` (same names and meanings), set in Coolify's Environment Variables tab.

Server hygiene (see `docs/plan/performance-audit.md`):

- A Hetzner Cloud Firewall allowing only 22, 80 and 443 inbound. The database's "Make it publicly available" option stays **off**; connect with an SSH tunnel.
- SSH by key only (`PasswordAuthentication no`).
- A 2 GB swap file (`vm.swappiness=10`).
- Coolify's Docker cleanup turned on, so old images do not pile up after each deploy.
- Scheduled database backups in Coolify, stored off the server (S3-compatible, e.g. R2). Prove one restores with `tools/restore-drill.sh <backup>` (see [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md)).

## 1. Deploy the API and database (Render, previous setup)

1. Open the Render blueprint link for this repository:
   `https://dashboard.render.com/blueprints/new?repo=https://github.com/drethesilvaa/ASCENSIS`
2. Select the `ascensis-db` PostgreSQL database and `ascensis-api` web service from `render.yaml`.
3. Set `EXPO_ACCESS_TOKEN` as a secret on the API service. It is optional for basic Expo push delivery, but recommended when enhanced Expo push security is enabled.
4. Keep `PUSH_ENABLED=true`.
5. Wait for the API health check to pass:

   `https://<render-service>.onrender.com/api/v1/health`

The API runs Prisma migrations before starting. Never use the local Docker database URL in a mobile build.

## 2. Configure EAS environments

From `apps/mobile`, create the production URL variable after the Render service is live:

```bash
npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_API_URL --value https://<render-service>.onrender.com/api/v1 --visibility plaintext
npx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://<render-service>.onrender.com/api/v1 --visibility plaintext
```

The EAS project id is already configured in `app.json`, `eas.json`, and the example environment file.

## 3. Build test versions

For store releases (TestFlight and Google Play), the one-time store setup and the `pnpm release:mobile` script that builds and uploads both apps at once, see [`apps/mobile/README.md`](../apps/mobile/README.md).

```bash
npx eas-cli@latest build --platform android --profile preview-reality
npx eas-cli@latest build --platform ios --profile preview-reality
```

The preview Android profile produces an installable APK. The preview iOS profile produces an internal distribution build for registered devices. Store builds use the `production` profile.

## 4. Verify the critical journey

On each platform:

1. Register a new account.
2. Complete onboarding and create a character.
3. Open Settings → Notifications → Turn on push for this device.
4. Enable push for achievements and milestones.
5. Log an activity and complete a quest.
6. Confirm the event appears in the in-app inbox.
7. Trigger a milestone from the test account and confirm the device receives the Expo push notification.
8. Confirm the API `PushToken` row exists and the notification receives a `pushedAt` timestamp.

## 5. Current limitation

The repository contains the complete deployment configuration, but a production API URL cannot be created from this workspace until the Render blueprint is connected to a Render account. Do not create EAS builds before the API URL is configured; they would open successfully but could not authenticate or sync data.
