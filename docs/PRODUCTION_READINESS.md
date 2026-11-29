# Production readiness audit — 2026-11-29

A pass over the post-submission hardening checklist (ten areas), done against this repository and the local stack. The rule throughout was **no change that needs a new App Store or Play build**. Server changes ship with a normal Coolify deploy. The one app change is plain JavaScript, so it can go out as an over-the-air update.

Two earlier security reviews ([SECURITY_REVIEW.md](SECURITY_REVIEW.md), 2026-11-20 and 2026-11-29) and the [performance audit](plan/performance-audit.md) cover authentication, injection, IDOR, headers and query cost in depth. They are not repeated here; this pass re-checked those areas only where the checklist asked something they did not.

**Labels used below**

- **OK** — checked in code and/or by a test; nothing to do.
- **Fixed** — a gap found and closed in this pass.
- **You** — can't be checked from the repository (Coolify, Hetzner, DNS, store consoles). Has to be done or confirmed by hand.
- **Gap** — real, and deliberately left open. The reason is given.

## What changed in this pass

| Change | Where | Why |
| --- | --- | --- |
| **Daylight-saving fix for the athlete's day** | `modules/scheduler/timezones.ts`, run at the start of every scheduler tick | The stored UTC offset decides the athlete's calendar day: the daily quest reset, streaks and XP day caps. It was set only at registration and onboarding. So since EU summer time ended on 2026-10-25, every athlete in Portugal who signed up in summer has had their day roll over an hour late. The app already sends the IANA zone (`Europe/Lisbon`) at registration, so the server now works out the current offset from it, one query per distinct zone. Zones that mean "unknown" (`UTC`) are left alone. |
| **Kill switches** | `common/features.ts`, `GET/PUT /admin/features[/:key]`, migration `20261129150000_feature_switches` | Turn off one area without an app update: `maintenance`, `read_only`, `registration`, `quest_claims`, `leaderboards`, `guilds`, `rivalries`, `challenges`, `games`, `imports`, `health_sync`, `coach`, `organisations`, `photo_uploads`. Blocked routes answer `503 { code: "FEATURE_DISABLED", message }`, and the released app already shows that message. Staff accounts, public routes and `/auth/*` are never blocked, so a pause can't sign anyone out. A change takes effect within 15 s. Messages are translated to pt-PT. If the switch table can't be read, requests go through (fail open). |
| **Offline outbox keeps items on 429/502/503/504** (app, OTA) | `apps/mobile/src/stores/outbox-rules.ts` | Traefik answers 502/503 for a few seconds during every Coolify deploy, and the outbox treated those like a refusal: queued offline logs were marked "refused". It now keeps them and retries. A plain 500 is still shown, so a bad request isn't retried forever. **Builds without this OTA still have the old behaviour**, which is one more reason to deploy at quiet hours. |
| **`/ready` deep health check** | `modules/catalog/ready.controller.ts` | `/health` only says the process is up. `/ready` also runs `SELECT 1` (3 s timeout) and reports whether the scheduler ticked in the last 35 minutes. It answers 503 when the database is down. Its error output is fixed words, so it never shows hostnames or configuration. |
| **Request ids and structured failure logs** | `common/request-context.ts` | Every response carries an `x-request-id` header, and a 500's body includes `requestId` (an added field; older apps ignore it). Each 5xx and each request slower than 2 s writes one JSON log line: request id, method, route pattern, status, duration, user id and app version. Sentry events are tagged with the request id. |
| **No one-time tokens in logs** | `common/exception.filter.ts` | Error logs used `request.url`, which includes the query string, and email-link pages carry one-time tokens there. They now log `request.path`. |
| **Push delivery isolation** | `modules/notifications/notifications.service.ts` | The Expo `send` and `getReceipts` calls had no timeout, and one athlete's failed send aborted the rest of the batch. There is now a 15 s timeout, failures are handled per athlete, and sends are split into chunks of 100 (Expo's limit). A notification is marked pushed only if Expo accepted it. |
| **Per-route rate limits on game writes** | `@Throttle` on `POST /activities` (60/min), `/activities/batch` (10/min), quest claim (30/min), claim-all (20/min), photo uploads (10–20/min), push token (10/min) | The global ceiling of 300/min was the only limit on these routes. The activity limit is generous on purpose: released builds treat a 429 as a refusal when the outbox flushes. |
| **Bounded database pool** | `DATABASE_POOL_MAX` (default 10), 10 s connection timeout | The pool size was implicit. A request that can't get a connection now fails with a logged error instead of hanging. |
| **Backup restore drill** | `tools/restore-drill.sh <backup>` | Restores any `pg_dump` backup (custom format or SQL, optionally gzipped) into a throwaway Postgres 18 bound to localhost. It then checks the migration history against the repository, prints row counts, checks that every character's cached XP equals its ledger, and removes the container. Tested on a dump of the local database (10 s). |
| **Exploit tests** | `apps/api/test/launch-hardening.e2e-spec.ts` (14 tests) | See section 2. |

## 1. API and backend security

| Item | Status | Evidence |
| --- | --- | --- |
| Rate limiting per endpoint | **Fixed** | Auth routes already had their own limits (10/min; reset 3/min). Game writes now have theirs (table above). The limiter is in-memory, which is correct for one instance. **If you ever run two API instances, it needs a shared (Redis) store.** |
| Brute-force protection | OK | Login, register, reset and verify are limited per IP. Argon2id hashing; dummy hash on unknown emails. There is no per-account lockout, on purpose: a lockout lets an attacker lock other people out. |
| IDOR / BOLA | OK | `authorization.e2e-spec.ts` covers every private resource (404 for others). The new tests add cross-user quest claims. `CurrentUser` only comes from the verified token. |
| JWT lifecycle | OK | 15 min access, 30 d rotating refresh with family revocation on reuse. Sign-out, password change and deletion revoke tokens. A role change takes up to 15 min to apply (accepted, documented). |
| Admin endpoints | OK | `@Roles('ADMIN')` on the server; tested 403 for normal users, including `/admin/features`. |
| Input validation | OK | A Zod pipe on every body and query; unknown keys are stripped. |
| SQL injection | OK | No `$queryRawUnsafe`. The only raw SQL is tagged-template advisory locks and the new `SELECT 1`, both parameterised. |
| CORS | **You** | The server refuses to start in production with `CORS_ORIGINS=*`. Confirm the Coolify value lists only real origins. The API uses Bearer tokens only, so CORS isn't a session-riding vector. |
| Sensitive data in logs | **Fixed** | Query strings removed from error logs. Sentry is set to send no bodies, headers, IPs or query data. |
| API abuse | **Fixed** (partly) | Route limits as above. Per-user limits would need a tracker that runs after authentication (see Gaps). |
| XP / Power / rank manipulation via direct calls | OK | Covered in section 2. |

## 2. Game mechanics integrity

The architecture already did the important things. XP is an append-only ledger (`XpEntry`), and the total is always its sum. A unique `(userId, sourceType, sourceId)` makes a double award impossible at the database level. Every progression write runs inside a transaction holding a per-athlete `pg_advisory_xact_lock`, so concurrent requests from one athlete run one at a time. Power, attributes, rank and level are always recomputed by the engine from stored evidence and never taken from the client.

| Item | Status | Evidence |
| --- | --- | --- |
| XP validated server-side | OK | Ledger plus the engine's XP rules and day caps. *Test: forged `xp`, `level`, `status`, `userId` fields are ignored.* |
| Power Level not client-controlled | OK | Recomputed in `ProgressionService.run`; no endpoint accepts it. |
| Attribute updates validated | OK | Evidence scoring with bounds, self-report caps (65) and flagged data held at reduced weight. |
| Potential rules server-side | OK | `packages/engine` only. |
| Quest reward once | OK | *Test: 6 concurrent claims → one 201, five 409, one ledger row.* |
| Daily reset across timezones | **Fixed** | Daylight-saving offset sync (above). The reset itself was already per athlete. |
| Weekly/monthly boundaries | OK | Same per-athlete day; covered by `quest-loop`, `guilds`, `social` tests. |
| Idempotent submissions | OK | Manual duplicates → 409 `duplicate_activity` (the outbox treats it as done). Imports are idempotent on `externalId`. *Test: 5 racing identical posts → one stored.* |
| Leaderboards server-controlled | OK | Computed from server state, with snapshots. |
| Sport switching | OK | Rank uses all-time peaks by design, so switching never costs rank (documented in STATUS). |
| Peaks immutable | OK | Peaks are derived from validated evidence; there is no write endpoint. |
| Assessment cooldowns / limits | OK | `assessments.controller.ts`, belts and self-report caps; covered by `belts`/`progression` tests. |
| Suspicious submissions flagged | OK (no reviewer UI) | Flagged at reduced weight. The staff inbox lists them. |
| Atomic reward transactions | OK | `ProgressionService.mutate`: the write and its recalculation commit together or not at all. *Test: log → delete three times → ledger back to where it started (no farming).* |

**Critical test from the checklist:** done as automated tests, and all of it is handled. Self-awarded XP is ignored, double claims and repeated activities are refused, another user's quest returns 409 with no XP, and attribute changes aren't accepted from the client.

## 3. Database and infrastructure

| Item | Status | Notes |
| --- | --- | --- |
| Automated backups | **You** | DEPLOYMENT.md says Coolify scheduled backups go off-server (S3/R2). Confirm that they run and that the files land off the Hetzner box. |
| Restore test | **You** (tool ready) | Download the latest Coolify backup and run `tools/restore-drill.sh <file>`. It takes about a minute. Do it before launch and then monthly. |
| Point-in-time recovery | **Gap** | Coolify's Postgres has dumps only, no WAL archiving. The worst case loses everything since the last dump. Choose a backup interval you can live with (hourly is cheap at this size), or move to a managed Postgres with PITR when revenue justifies it. |
| Connection pool limits | **Fixed** | `DATABASE_POOL_MAX`. |
| Slow query monitoring | **Fixed** (requests) / **You** (queries) | Requests over 2 s are now logged with their route. For query-level detail, enable `pg_stat_statements` on the Coolify database. |
| Indexes | OK | The performance audit covered them; the migrations test asserts indexes exist. |
| Storage, CPU, RAM alerts | **You** | Coolify → Server → Metrics/Notifications (disk > 80 %, memory). Hetzner Cloud also sends CPU alerts. |
| API uptime monitoring | **You** | Point an external monitor (Better Stack, UptimeRobot) at `https://ascensis-api.svidadev.com/api/v1/ready` every minute. Alert on non-200 and on `"scheduler":{"ok":false}`. |
| Error rate alerts | **You** | Sentry alert rule: "more than 10 events in 5 minutes" on `ascensis-api`. |
| SSL expiry | **You** | Traefik renews Let's Encrypt itself; most uptime monitors can also warn 14 days before expiry. |
| Domain expiry | **You** | Turn on auto-renew for `svidadev.com` at the registrar. |
| Redis/cache failure | N/A | There's no Redis. The kill-switch cache is in-process and fails open. |
| Migration rollback | **Gap** (by design) | Prisma has no down migrations. The strategy is additive migrations only (this pass's migration is one new table), roll forward to fix, and restore from backup for a disaster. Take a manual backup in Coolify before any deploy that changes the schema. |
| Compatibility with older apps | OK | Every migration in this pass is additive. Keep the rule: add, migrate data, remove only when no client reads it. |

## 4. API compatibility with the released app

| Item | Status | Notes |
| --- | --- | --- |
| Responses match the released app | OK for this pass / **Gap** in general | Everything added here is additive: a new header, a `requestId` field on 500s, new routes, and a 503 the app already shows. There's no automated contract test pinned to the submitted build. |
| No renamed fields, enums, date formats, pagination | OK for this pass | Not changed. |
| Exact version | **Gap** | The repository has no tags, so the commit behind the submitted 1.0.0 build is unknown. The server already records each user's `lastAppVersion` (`Profile`). Once you say which commit was submitted, tag it (`git tag mobile-1.0.0 <sha>`). After that, `git diff mobile-1.0.0 -- apps/api/src '*.schemas.ts'` before each deploy shows exactly what the released app could feel. |

Recommended next step: a contract test that boots the API and checks the response shapes of the 15–20 calls the released app makes on launch (session, me, progression, quests, activities list/create, notifications, feed) against JSON fixtures recorded from the tagged commit.

## 5. Monitoring and observability

| Area | Status |
| --- | --- |
| Centralised error tracking with stack traces | OK — Sentry API + app (when `SENTRY_DSN` is set; confirm it is in Coolify). |
| Structured logs with request ids | **Fixed** |
| Health `/health` and `/ready` | **Fixed** |
| Auth failure spikes | **You** — the 429 counts are not exported. A Sentry or log alert on `/auth/login` 429s needs a log drain (Coolify → Better Stack/Axiom). |
| Activity / progression / quest failures | OK — they surface as 5xx with their route in logs and Sentry. Scheduler failures are logged per athlete. |
| Push delivery failures | **Fixed** (isolation + logs). Receipts were already checked. |
| Dashboard | **You** — Sentry's issue stream plus the uptime monitor cover most of it. A log drain would add request-rate graphs. |

## 6. Push notifications

| Item | Status | Evidence |
| --- | --- | --- |
| Token registration and updates | OK | `POST /me/push-token` upserts by token: a reinstall or a new sign-in moves the token to the current account. |
| Reinstalls, device changes | OK | Same upsert. Sign-out removes the token. |
| Invalid tokens removed | OK | `DeviceNotRegistered` is removed both from the send response and from receipts 15 minutes later. |
| Permission status | OK | Handled in the app (Settings → Notifications). |
| No duplicate jobs | OK | Single scheduler lease; `ReminderLog` once per local day; group dedupe within 3 h. |
| Delivery after deployment | **You** | Step 7 of the checklist in DEPLOYMENT.md, on a physical device. |
| Failures don't break other operations | **Fixed** | Pushes run after commit, never throw, and now time out and are isolated per athlete. |
| Payload compatibility | OK | Payload unchanged in this pass. |
| Receipts monitored | OK, with one limit | Ticket ids are kept in memory, so a restart skips one round of receipt cleanup (documented in code). |

## 7. Feature flags and remote configuration

**Fixed** for server-side kill switches (above). How to use them:

```bash
curl -X PUT https://ascensis-api.svidadev.com/api/v1/admin/features/leaderboards \
  -H "Authorization: Bearer <staff access token>" -H 'content-type: application/json' \
  -d '{"enabled": false, "message": "Leaderboards are back after the weekly reset."}'
```

What this does not cover, and why:

- **Changing what the released app shows** (promotional content, links, new toggles). The released app has nothing that reads remote configuration, so this needs an app change. It can ship as an OTA update: `runtimeVersion` follows the app version, so OTA reaches every 1.0.0 build. Note that OTA is itself remote configuration for the JavaScript.
- **"Disable rewards or progression"** is covered by `quest_claims` (completed quests stay claimable afterwards). Turning off XP from activities would mean refusing activity logs, and that loses data, so no switch for it was added. `read_only` is the emergency brake.
- **Rolling out to a group of users** isn't built. Add it to `FeatureGuard` when it's needed (for example, a list of user ids or a percentage on the switch row).
- **Creator Club access**: `organisations` turns off clubs entirely. Access itself is already controlled by entitlements (`BILLING_ENFORCED`).

## 8. User data and privacy

| Item | Status | Evidence |
| --- | --- | --- |
| Account deletion deletes data | OK | `users/delete-account.ts`: one transaction, every owned row cascades, R2 photos are removed by prefix, and the referral row is anonymised (documented in the privacy policy). Password re-entry is required. `account-deletion.e2e-spec.ts`. |
| Privacy policy matches collection | OK (by reading) | The `/privacy` page lists profile, health, photos, Sentry and creator codes. **You**: re-read it once against the stores' privacy labels. |
| Terms accessible | OK | `/terms` page; linked in the app. |
| No sensitive data in responses | OK | Player cards are a fixed selection of fields; the security reviews probed this. |
| Private activity, privacy settings server-side | OK | Photos: owner, or a friend when `publicActivityPhotos`. Routes trimmed and opt-in. Leaderboards filter `leaderboardVisible`, the age bracket and minors on the server. |
| Data export | OK | `GET /me/export`. |
| Third parties get only what they need | OK | Sentry has no personal data. RevenueCat gets the user id. Resend gets the email. Expo gets the token and message. |

## 9. External services — what happens during a 30-minute outage

| Service | Effect | Data lost? |
| --- | --- | --- |
| **Postgres** (Coolify) | API answers 500; `/ready` 503; the app shows "server unavailable". The outbox keeps queued logs (network errors; 502/503 too after the OTA). | No (only data since the last backup if the disk itself is lost). |
| **Hetzner server** | Everything down; same as above from the app's side. | No. |
| **Expo push** | Pushes fail after a 15 s timeout and are logged. The inbox still has every notification. | Pushes from that window are not retried. |
| **Resend (email)** | Verification and reset emails fail; sending is off the request path and errors are logged. New accounts can't verify until it's back (the app has "resend link"). | No. |
| **Cloudflare R2** | Photo upload and display fail (photo routes 500). Everything else works. | No. |
| **RevenueCat** | Purchases sync later (webhook retries on 5xx). Entitlement checks use stored rows. | No. |
| **Sentry** | Nothing visible; errors go unreported for that window. | Reports only. |
| **DNS / Cloudflare in front** | Same as the server being down. | No. |
| **Expo OTA (u.expo.dev)** | The app starts on the bundle it already has. | No. |

## 10. Release management

| Item | Status | Notes |
| --- | --- | --- |
| Staging environment | **Gap** | There is none; local Docker plus the e2e suite play that role. The cheapest real staging is a second Coolify app on the same server with its own database and `staging.` subdomain. |
| Automated tests before deploy | **Gap** | No CI (`.github/` doesn't exist). Coolify builds from `main` without running tests. Add a GitHub Actions workflow running typecheck, lint, unit and e2e (Postgres service container), and require it before merging to `main`. |
| Migration validation | OK | `migrations.e2e-spec.ts` applies every migration to an empty database and checks there's no drift. |
| Rollback | OK, roughly | Coolify can redeploy a previous image. Database: roll forward, or restore. |
| Env vars checked | OK | `config/env.ts` refuses to start in production with placeholder or missing secrets. |
| No secrets in the repository | OK | `.env*` is ignored and was never committed. **Note:** the RevenueCat iOS key in `eas.json` is the *public* SDK key (`appl_…`), which is meant to ship in the app. That's fine. |
| Deployment log | OK | Coolify keeps every deployment with its logs. |
| Deploy when you can watch | **You** | Habit. Deploy at quiet hours (Portuguese early morning), and watch Sentry and `/ready` for 15 minutes afterwards. |

## To do, in order

1. **Deploy this pass** (Coolify; the migration runs in the pre-deployment command). Then check `GET /api/v1/ready` and the scheduler's next tick (`"scheduler":{"ok":true}`).
2. **Publish the outbox fix over the air**, once you're happy with it: from `apps/mobile`, run `APP_VARIANT=reality npx eas-cli update --channel production-reality --environment production --message "Keep offline logs during server restarts"`.
3. **Run the restore drill** on a real Coolify backup: `tools/restore-drill.sh ~/Downloads/<backup>`.
4. **Uptime monitor** on `/ready`, plus a **Sentry alert rule** on the API.
5. **Tag the submitted commit** (`git tag mobile-1.0.0 <sha>`) so compatibility can be checked against it.
6. **CI**: `.github/workflows/ci.yml` runs typecheck, lint, unit and e2e (against Postgres 18) on every push to `main` and every pull request.
7. Decide how often backups run (no PITR) and confirm they're stored off the server.
8. Later: staging app on Coolify; a contract test for the released build; a log drain if you want request-rate dashboards.

## Gaps left open on purpose

- **Per-user (rather than per-IP) rate limits.** The throttler runs before authentication. Keying it on an unverified token would let anyone exhaust another person's limit by forging tokens with their id. It needs a tracker that runs after the auth guard. Today, the advisory lock and the XP day caps already make flooding pointless for progression.
- **Moving country between app opens.** The app already sends its zone and offset on every launch and foreground (`apps/mobile/src/services/timezone.ts`), and the scheduler now also moves stored offsets across daylight-saving changes. Someone who never opens the app after moving keeps their old zone until they do, which only matters for reminders.

## Verification

- Engine: 301 unit tests pass. API: 57 unit tests pass (4 of them new). Mobile: 28 unit tests pass (1 new). API and engine typecheck clean; mobile typecheck clean.
- API integration suite (real Postgres): 314 of 315 pass. The 14 new tests in `launch-hardening.e2e-spec.ts` all pass. The one failure, `guilds › settles the week once: streaks, league moves and promotion pay`, **fails the same way without these changes** (checked by stashing them). It depends on the date — today is a Sunday, the week boundary — and was not investigated further in this pass.
- The restore drill was run against a dump of the local database, not a production backup.
- **Not verified:** the production environment (Coolify settings, backups, CORS, Sentry DSN), push delivery on a device, the OTA update (not published), and how the released build behaves in front of a kill switch (checked by reading the app's error handling, not by running it).
