# Performance and infrastructure audit

Date: 2026-11-29. Scope: API (`apps/api`), database schema, deploy setup, mobile bundle.

Production runs at `ascensis-api.svidadev.com` on a self-hosted Hetzner server (`78.47.43.126`, SSH alias `ascensis-db`) managed by **Coolify** (Traefik proxy, Nixpacks build), **not** on Render.

## Server measurements (2026-11-29, up 1 day 14 h)

| Resource | Value |
| --- | --- |
| CPU | 2 vCPU, load average 0.3 |
| RAM | 3.8 GB total, 1.65 GB used, 2.2 GB available, **no swap** |
| Disk | 8.5 GB of 75 GB (12%); Docker images 6.7 GB, 0.7 GB reclaimable; volumes 146 MB |

Memory by consumer:

| What | RAM |
| --- | --- |
| Ascensis API container | 432 MB: Node app 330 MB + a **`pnpm` parent process 125 MB** that does nothing but wait |
| Coolify (panel, Horizon workers, Reverb, its Postgres and Redis) | ~500 MB |
| Traefik proxy | 120 MB |
| Ascensis Postgres 18 | 46 MB (the database is still small) |

The server has plenty of headroom today. Coolify is the largest fixed cost, which is the price of the panel. The code findings below are about growth, not current load.

### Server findings

- **`pnpm` kept alive as a parent process: 125 MB wasted.** The container starts with `pnpm --filter @ascensis/api start:prod`, so pnpm stays resident for the container's lifetime. In Coolify set the start command to `cd apps/api && node --enable-source-maps --import ./dist/instrument.js dist/main`, and move `prisma migrate deploy` (and the seed, if it runs) to the pre-deployment command, so restarts don't run them.
- **No swap.** With 3.8 GB and no swap, a memory spike (a build on the same box, a leak) kills processes instead of slowing down. Add a 2 GB swap file with `vm.swappiness=10`.
- **Old images.** 0.7 GB reclaimable now, and it grows with each deploy. Turn on Coolify's Docker cleanup (Server → Settings) or run `docker image prune -a` periodically.
- **Builds run on the production box.** Nixpacks builds the whole monorepo (Expo dependencies included) on the same 2 vCPUs that serve users. Fine for now; if deploys start slowing the API, build in GitHub Actions and pull the image.

### Security findings (seen in the same output)

- **Postgres is reachable from the internet** on port 5433 (Coolify's "Make it publicly available" proxy, `0.0.0.0:5433`). Turn it off and connect through an SSH tunnel (`ssh -L 5433:<db-container>:5432 ascensis-db`) when you need it.
- **Port 8080 is open**, which is usually the Traefik dashboard/API; **8000** (Coolify panel over plain http) and **6001–6002** are open too. Put a Hetzner Cloud Firewall in front allowing only 22, 80 and 443, and reach the panel through its https domain.
- **Root SSH with a password.** The server asked for root's password rather than accepting your key. Install your key (`ssh-copy-id ascensis-db`), then set `PasswordAuthentication no` in sshd.

## Summary

The code is not wasteful per request: queries are indexed, list endpoints are bounded, photo listings never load bytes. The cost that will grow is **background work and data that is never deleted**. Right now, with few users, the server barely notices. These are the things that will hurt as users accumulate, in order of impact.

## Findings

### 1. The scheduler wakes every athlete, forever (CPU, DB writes, disk) — high

`scheduler.service.ts` runs every 15 minutes and calls `ensureFresh` for **every character in the database**, one at a time:

- A staleness query per athlete, 96 times a day: 1,000 athletes is about 96,000 queries/day just to learn that nothing needs doing.
- Once a day each athlete gets a full recalculation (`daily_refresh`), **including people who stopped using the app months ago**. A recalculation loads every activity with its sets, all assessments, milestones and game results, runs the engine, does dozens of sequential upserts and writes new rows (see 2).

Fix:
- Select the stale athletes in one SQL query (calculatedAt before their local day, or old engine version) instead of checking each one.
- Refresh daily only athletes active in the last ~14 days (or with an active rivalry, challenge or guild duel). Inactive athletes are refreshed weekly; opening the app already calls `ensureFresh`, so they are up to date when they come back. Leaderboard values of inactive athletes can be up to a week old; acceptable since the board already filters on confidence.

### 2. History tables grow without limit (disk) — high

There is no retention job anywhere. Rows written and never deleted:

| Table | Written | Size driver |
| --- | --- | --- |
| `CalculationRun` | every recalculation, **even when nothing changed** (`changes: []`) | daily per athlete via finding 1, plus every write |
| `PowerSnapshot` | when power moves (freshness decay moves it most days) | `breakdown` and `specializations` JSON on every row |
| `AttributeSnapshot` | per changed attribute per run | many rows per run |
| `RefreshToken` | every token refresh (access TTL 15 min, so several per active day per device) | revoked and expired rows kept forever |
| `Notification`, `ProgressionEvent` | every event | JSON payloads |
| `ReminderLog`, `SyncBatch`, `LeaderboardSnapshot`, email/password tokens | per action | small but unbounded |

Fix: a daily cleanup step in the scheduler (batched deletes, e.g. 5,000 rows at a time):
- `RefreshToken`: delete expired, and revoked older than 30 days (keep a short window for reuse detection).
- Email verification / password reset tokens: delete expired.
- `CalculationRun`: do not create a row when there are no changes; keep 90 days.
- `PowerSnapshot`: keep everything for 90 days, then one per week per athlete; drop `breakdown` from rows older than 30 days (the screen only needs the latest).
- `AttributeSnapshot`: same thinning as power (daily → weekly after 90 days).
- `Notification`: delete read ones after 90 days, all after 1 year. `ProgressionEvent`: seen after 30 days.
- `ReminderLog`, `SyncBatch`: 60 days. `LeaderboardSnapshot`: 12 weeks.

Check first that the calculation-history and power-chart screens do not page further back than what is kept.

### 3. A recalculation is ~100+ sequential round trips (CPU, latency, DB connection time) — medium

`progression.service.ts#run` loads the athlete's whole history and then upserts each attribute state, specialization rating and snapshot one by one inside a transaction (45 s timeout) that holds a pooled connection. This runs on every activity log, edit, quest claim and daily refresh.

Fix, in order of payoff:
- Writes first: collect the snapshot rows and insert them with one `createMany` per table, instead of one `create` each. Attribute states already skip unchanged rows; keep that.
- Reads: inside a transaction they share one connection, so `Promise.all` does not help there. The gain is in reading less (next point), not reading in parallel.
- Longer term (already in STATUS.md): an incremental mastery ledger so a recalculation does not read every activity and set ever logged.

### 4. Leaderboards read up to 20,000 rows per view (RAM, CPU) — medium, later

`leaderboards.controller.ts` (`LIMIT = 20_000`) loads every ranked athlete into memory on each open to compute your position and percentile, and the weekly XP board passes up to 20,000 user ids into a `groupBy`. Fine at hundreds of users, heavy at tens of thousands and multiplied by every board a user taps through.

Fix when the user base grows: compute position with `COUNT(*) WHERE value > mine`, percentile from the same count, and fetch only the top 50 plus neighbours. Or cache each board for a few minutes in memory (single instance) since `LeaderboardSnapshot` already tolerates weekly granularity.

### 5. Photos are proxied through Node (RAM, bandwidth) — low

`/photos/:id`, `/guild-photos/:id`, `/organisation-photos/:id` download the whole object from R2 (or Postgres) into a buffer and send it. Responses are `immutable` for a year, so phones fetch each photo once, but the server still pays for every first view.

Fix: proxy the domain through Cloudflare (orange cloud) so the edge caches these immutable responses, or add a small in-memory LRU. Confirm R2 is configured in production so no photo bytes remain in Postgres (`photos:to-r2` / the start-up migration).

### 6. Push sending does per-user queries — low

`notifications.service.ts` looks up push tokens and the unread count per user inside the loop. Fine at current volume; batch both queries when sending to many users at once (Monday recap).

### 7. Mobile bundle: 22 MB of 1024×1024 PNGs — client, not server

The Reality build bundles 31 images totalling about 22 MB (badges ~1 MB each at 1024 px, the default avatars 1.1 MB each) for images shown at icon or card size. This makes the store download and the app's memory bigger, not the server.

Fix: resize to 2–3× the largest display size (e.g. 384 px for badges) and convert to WebP; expect roughly 22 MB → 2–3 MB. `assets/art` (107 MB, mostly fantasy art and `_reference`) is not bundled, but it bloats the repo and EAS uploads; move unused art out of `apps/mobile/assets` or add it to `.easignore`.

### 8. Deploy configuration is out of date — housekeeping

`render.yaml` and `docs/DEPLOYMENT.md` describe Render; production is a self-hosted server whose setup is not in the repo. If the server runs the same start command as `render.yaml`, every restart runs `prisma migrate deploy` and the seed through `tsx` (TypeScript compiler in memory on each boot). Record the real setup (process manager, reverse proxy, Postgres version and config, backups) in the repo, and run the seed only on deploys that change content.

### Local machine (not the server)

`.claude/worktrees/` holds four old worktrees of already-merged branches, 1.4 GB each (5.6 GB). They can be removed once you confirm nothing uncommitted is left in them.

## Status (2026-11-29)

Done in code (integration suite: 300 of 301 pass; the one failure, guild promotion in `guilds.e2e-spec.ts`, fails identically on the commit before these changes):

- Scheduler: one query for stale athletes; daily for athletes seen in the last 14 days, weekly for the rest; rivals always (finding 1).
- `RetentionService`, once per UTC day from the scheduler (finding 2). Rules and reasons are in the file header.
- No `CalculationRun` without changes; snapshots inserted with `createMany` (finding 3, write side).
- Power and attribute charts read the latest points instead of the oldest (bug found while auditing).
- Reminders ignore quests whose window has passed (needed now that inactive athletes refresh weekly).
- Push delivery reads profiles, tokens and counts for the whole batch up front (finding 6).
- Badges and default avatars: 720 px WebP, 22 MB → 2.5 MB (finding 7).
- `docs/DEPLOYMENT.md` documents the Coolify setup; `render.yaml` marked legacy (finding 8).

Left for you (server/panel, not code): steps 0 and 1 of the plan. Not done on purpose: leaderboard counting (4) and photo edge caching (5), not needed at current scale; the incremental mastery ledger.

## Plan

| Step | What | Effort | Gain |
| --- | --- | --- | --- |
| 0 | Security: close 5433/8080/8000 with a Hetzner firewall, SSH key only | 30 min | DB and panel no longer exposed |
| 1 | Coolify: start `node` directly, migrations in pre-deploy, swap file, image cleanup | 30 min | ~125 MB RAM, faster restarts, no OOM kills |
| 2 | Retention job (finding 2) + skip empty `CalculationRun` rows | half a day | stops unbounded disk growth |
| 3 | Scheduler: one stale query, daily for active / weekly for inactive athletes (finding 1) | half a day | most background CPU and writes |
| 4 | Batch writes in recalculation (finding 3) | half a day | faster logging, shorter connection hold |
| 5 | Resize badge and avatar images to WebP (finding 7) | 1–2 h | ~20 MB smaller app |
| 6 | Document the real server setup; seed only when needed (finding 8) | 1 h | faster restarts, reproducible deploys |
| Later | Leaderboard counting/caching (4), photo edge cache (5), push batching (6), incremental mastery ledger | when users grow | scale |

Steps 2–4 need integration tests run against a throwaway database, as the existing suite does.

## Still to check

Table sizes in the production database, to see which history table grows fastest (container `zlct5uhhxv44magix1t3ielp`):

```sql
select relname, n_live_tup, n_dead_tup, pg_size_pretty(pg_total_relation_size(relid))
from pg_stat_user_tables order by pg_total_relation_size(relid) desc limit 20;
select pg_size_pretty(pg_database_size(current_database()));
```

Also confirm that Coolify's scheduled database backups are on and stored off the server (S3 or R2), and whether Traefik compresses JSON responses (a `compress` middleware on the API's route).
