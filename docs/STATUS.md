# Status

> Launch hardening (kill switches, `/ready`, request ids, the daylight-saving fix, the restore drill) and the checklist of what still needs doing by hand are in [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) (2026-11-29).

State of the project on 2026-11-10, engine 1.0.0. This page separates what is implemented and verified from what is implemented but unverified, and from what is not done.

## Run tracking update — 2026-11-27

Ascensis now has the first live-running slice: native foreground/background GPS tracking via `expo-location`, pause-safe local samples, live distance and pace, route preview, elevation gain, GPS-derived splits, crash/relaunch recovery, and direct route storage on manually logged activities. The running hub now also exposes weighted average pace, rolling eight-week distance/session trends, and recent runs with direct links to their detail pages.

Review fixes (2026-11-29): a pending run only pre-fills the log of the session it came from; live and saved distance share one rule (fixes over 50 m accuracy skipped) and never bridge a pause; splits skip paused gaps; elevation gain uses a 3 m hysteresis band; long sessions are thinned instead of losing their start; GPS samples are written to disk at most every 15 s (and when the app leaves the foreground); the API refuses a route on a type without routes or one whose length disagrees with the logged distance by more than 1.5× (+300 m). Not yet checked on a device: background tracking, the Android foreground notification, and real GPS altitude.

The route/privacy model remains unchanged: the athlete sees the full route, while friend-visible routes are still opt-in and have their ends trimmed. Apple Health and Health Connect remain read-only integrations; imported watch/Strava/Garmin routes continue to use the existing route-import path.

## Start countdown — 2026-11-29 (branch `codex-ascensis-watch`)

Sports timed from the first second start with 3 · 2 · 1 on the phone and the watch, and say so under the Start button: running, cycling, swimming, rowing, wheelchair racing, handcycling, para swimming, HIIT and WOD (`COUNTDOWN_ACTIVITY_TYPES` in the engine; the watch list is checked against it by a test). Strength, walks, hikes, yoga, mobility, matches, combat sports and the rest start straight away. On the phone the countdown buzzes each second, can be tapped to start now, or cancelled; a watch workout started from the phone counts down on the phone only. Checked: typecheck, lint, tests, the watch notice in the simulator. **Not checked:** the phone countdown on screen.

## Saved routes and the watch map — 2026-11-29 (branch `codex-ascensis-watch`)

- **Saving:** "Save route" on any session with a GPS route: your own (whole route), or a friend's in the feed when they share routes (ends trimmed 200 m, same as the feed). Kept in `SavedRoute` (migration `20261130150000_saved_routes`), up to 100 per athlete, under `/routes` (list, detail, save, rename, delete).
- **Attempts and best time:** a session links to the route it followed (`Activity.savedRouteId`), sent by the phone on a phone-recorded run or read from the watch workout's `AscensisRouteId` metadata on the Health import. The best time counts sessions that covered at least 90 % of the route. Deleting a route keeps the sessions.
- **Phone:** Routes screen (from the running hub) with map, distance, climb, best, attempts, rename and delete; "Run it again" opens Start with the route picked. The start screen offers a route for runs on the phone and for distance sports on the watch.
- **Watch:** the phone sends the routes list as one file (WatchConnectivity `transferFile`, newest wins). Start → Route lists them (outline, distance, climb, best). While following one: a "To go" page (distance left, progress rule), a live map page (planned route lavender, ground covered gold, your position), a buzz when you are more than 40 m off for 3 fixes and another when back on, and a buzz at the finish. A route picked on the phone reaches the watch through the application context (used only for a start within 2 minutes). The map page also shows on every outdoor distance workout without a route.
- **Climb:** the watch counts climb from GPS altitude (3 m steps) and saves it as `HKElevationAscended`. The iPhone importer uses that, or works it out from the route's altitudes, for any Health workout.

Verified: API e2e (322 tests, new `saved-routes` suite), typecheck, lint, the watch target and the iOS app build, and the watch screens shown with demo data in the simulator. **Not verified:** route following and the map with real GPS, file transfer to a real watch, and the off-route buzz outdoors. Map tiles need the iPhone nearby or a cellular watch; without them the lines draw on a blank map.

## Apple Watch app — 2026-11-29 (branch `codex-ascensis-watch`)

A watchOS app (`apps/mobile/targets/watch`, added to the Xcode project by `@bacons/apple-targets` on prebuild) records workouts with the watch's sensors for 20 sports, including running, football and basketball. A session can be started on either device:

- **On the watch:** pick a sport. The watch mirrors the session to the iPhone (HealthKit workout mirroring, watchOS 10 / iOS 17), which shows time, heart rate, distance/pace or calories live and can pause, resume or end it.
- **On the phone:** on the start screen, choose "Record on: Apple Watch" (offered once the watch app is installed). The phone wakes the watch app (`HKHealthStore.startWatchApp`), which then records and mirrors as above.

When it ends, the watch saves the workout to Health, tagged with its Ascensis type (`AscensisTypeKey` metadata). The phone then imports it through the existing Apple Health sync, so it is logged once, with the watch's heart rate, distance and route. The phone bridge is the local module `apps/mobile/modules/ascensis-watch` (mirroring handler installed at launch via an app-delegate subscriber). The watch sport list is checked against the engine and HealthKit by `apps/mobile/test/watch-sports.test.ts`.

Verified: the watch target and the full iOS app compile for the simulator. **Not verified:** anything at runtime. Mirroring, `startWatchApp`, live heart rate and the Health import need a real iPhone with a paired Apple Watch. Signing needs `ios.appleTeamId` (or EAS credentials) and a provisioning profile for `com.ascensis.reality.watchkitapp`. Wear OS is not done.

## Checks

| Check | Result |
| --- | --- |
| Engine unit tests | 132 passed |
| API unit tests | 9 passed |
| API integration tests (real PostgreSQL) | 91 passed, 7 files |
| Type checking (engine, API, mobile) | clean |
| Linting (oxlint for engine and API, ESLint + Expo config for mobile) | clean |
| Migrations | Four migrations (schema, contemporary outfits, profile photos, public profile controls) applied from zero to an empty database on every integration run; migrated database has no drift from the Prisma schema; constraints, cascades and indexes asserted |
| App walkthrough (web build against the real API) | Completed — see below |
| Native iOS build (simulator, debug) | Builds with 0 errors, installs and launches; only the welcome screen was observed |
| Native Android build | Not attempted |

Integration tests cover: registration, sign-in, refresh rotation and reuse detection, sign-out, password change, account deletion; ownership of every private resource (404 for others); staff-only routes; the full activity lifecycle including edit and delete with XP, evidence, records, quests and challenge rewards reverting; assessments, self-report caps, bodyweight rules, belts; ranks, classes and evolution; quests including claim and revocation; friends, guilds (scaled goals, leagues and weekly settlement, streaks, duels, group sessions, join requests, cheers, feed, creator-club links), rivalries (with settlement), challenges, leaderboards, realms, heroes; notification preferences and push-token ownership; profile photo upload, metadata stripping, replacement, removal, export and deletion; health sync idempotency, cross-source duplicates and purge.

## App walkthrough

Performed in the browser build of the app against the running API and database, with an account created for the purpose:

1. Welcome → sign-up → session restored after reload.
2. Onboarding (story intro, profile, disciplines) → character creation with live portrait.
3. Dashboard at the documented baseline: Overall Power 1,225, Dormant, level 1.
4. Logged a 5 km run through the form: server validated it, +39 XP, power 1,225 → 1,609, "The First Step" completed.
5. Claimed the quest: XP paid, achievement celebration shown.
6. Logged a strength session with the sets editor: second session of the day paid at half rate, level 2 reached, rank **Stirring** earned with its celebration.
7. Opened every screen (dashboard, quests, realm, character, attribute detail, power and rank, calculation history, records, assessments, milestones, evolution, classes, appearance, achievements, challenges and creation, guilds and creation, rivalries and creation, leaderboards, heroes, codex, friends, profile, settings, health data, notifications, activity history): all load from the API with no runtime error.

Not exercised by hand in the UI (covered by integration tests at the API level only): guild membership flows, rivalry acceptance and settlement, challenge invitations, evolution, class selection, account deletion.

## Implemented

**Engine** — activity validation and duplicate detection; evidence scoring with reference groups, bodyweight normalisation, bounds and self-report caps (65 assessment types); derived evidence and personal records from activities; three attribute layers (8 core, 41 specialization across 10 disciplines, 4 lifestyle) with current / peak / mastery, confidence and freshness; Physical, Specialization and Overall power with an inspectable breakdown; XP rules and level curve; ten ranks with eligibility; potential; nine forms and six classes; reassessment triggers; rediscovery; quest objectives and safety guardrails; fair-comparison helpers; seed content (26 quests, 30 achievements, 6 heroes, 5 realms, 10 lore entries).

**API** — 100 endpoints: authentication with rotating refresh tokens; profile, onboarding, export and deletion; character, class, evolution, titles; activities with atomic recalculation; assessments and milestones; progression read models and audit history; quests, collective goals, achievements; friends, guilds, rivalries, challenges, leaderboards, realms, heroes; codex and staff content management; notifications with preferences and Expo push delivery; health sync.

**Mobile** — 46 screens covering all nineteen areas in the brief; design system and icon set; vector character portrait with appearance editor; celebration overlay for milestones; activity logging in two taps with a sets editor, sleep and nutrition forms; offline outbox for activity logs; Apple Health and Health Connect providers; push registration; profile photo from the library (square crop, 512px JPEG), shown on the dashboard, profile, player cards, friends, leaderboards and rivalries, with the character portrait as fallback.

## Implemented but not verified on a device

These are written against the real libraries' type definitions and compile, but have **not** been run where they can actually work. Treat them as untested until someone does.

| Area | What has not been verified |
| --- | --- |
| **Apple Health** (`services/health/provider.ios.ts`) | Requesting HealthKit authorization and reading workouts, sleep, water and resting heart rate on a real device or simulator with data. Needs a development build; cannot run in Expo Go or the browser. |
| **Health Connect** (`services/health/provider.android.ts`) | Everything on Android: permission flow, reading sessions, aggregates. No Android build was made. |
| **Push notifications** | Obtaining an Expo push token needs a physical device and `EXPO_PUBLIC_EAS_PROJECT_ID`; server-side delivery needs `PUSH_ENABLED=true`. The server path is covered up to (not including) the call to Expo's service. |
| **Offline outbox on native** | Verified in the browser build's code path only by reading; the file-system branch has not been run on a device. |
| **Haptics, safe areas, keyboard avoidance, native modal presentation** | Web cannot show these. |
| **Choosing a profile photo** | The picker, square crop and JPEG conversion (`services/photo.ts`) have not been run on iOS or Android, nor completed in the browser. Upload, storage and display were verified with a JPEG sent straight to the API. |

The server side of health sync (validation, idempotency, duplicate handling, attribution, purge) *is* integration-tested.

## Native builds

iOS: `expo run:ios` generated the native project from `app.json` (HealthKit entitlement and usage strings, notifications, splash, icons), compiled it with Xcode 27.1 with 0 errors — including the HealthKit and Nitro native modules — and installed it on an iPhone 17 Pro simulator. The app launched, loaded its bundle from Metro (2,251 modules) and rendered the welcome screen with the custom fonts and vector art. **Nothing beyond that first screen was driven on the simulator**: sign-in, logging and the HealthKit permission flow remain unexercised on native.

Two things to know when building on this machine:

- CocoaPods fails with `Unicode Normalization not appropriate for ASCII-8BIT` unless the shell has a UTF-8 locale. Run builds with `LANG=en_US.UTF-8`.
- `ios/` and `android/` are generated (Continuous Native Generation) and git-ignored. Change native settings in `app.json`, not in those folders.

Before a store build: set real bundle identifiers if `com.ascensis.app` is not the one you own, configure signing, create the EAS project, and add `eas.json`.

## Known limitations

**Game design**

- **No age grading.** Scores adjust for the reference group (sex) but not for age. A 55-year-old is scored on the same tables as a 25-year-old. Leaderboards mitigate this only through rank brackets. The assessment definition has room for an age factor; none is implemented.
- **Benchmarks are judgement calls.** The tables are plausible reference points, not validated norms. They should be reviewed by a qualified coach or sports scientist before commercial launch, and the app already says the scores are game scores.
- **Skill attributes rest on ratings.** Grappling, Fight IQ, ball mastery and similar have no objective test; they come from self-ratings capped at 65 until verified by staff. Until a coach-verification flow exists, combat and ball-sport athletes will see lower discipline power than runners or lifters with timed, measured results. This is honest but will feel uneven.
- **Rank uses peaks from different times.** Rank power combines the best validated result of each attribute across all time, so it can reflect a profile never held all at once. This was chosen so that changing sport never costs a rank; current standing uses current values.
- **Flagged data needs a reviewer.** Unusual entries are held at reduced weight until a staff member accepts or rejects them through the API. There is no review UI and no queue.
- **Nutrition is logging only.** Meals are free text with optional macros; there is no food database, barcode scanning or calorie target, by design for now.

**Verification of results**

- "Verified" results exist in the model and in ranks 9–10, but the only way to verify is a staff endpoint. No federation, timing-system or competition integration exists. Ranks Zenithbound and Apex Ascendant are therefore unreachable without manual staff action.

**Platform**

- **In-process scheduler.** Every 15 minutes (one instance holds a lease) it refreshes athletes whose calculation is from an earlier day (daily for those who opened the app in the last 14 days, weekly for the rest, always both sides of a rivalry that is due), trims tables that only grow once a day (`RetentionService`: expired tokens, old history, logs), settles due rivalries and sends reminders: at most one each evening (expiring XP, a quest nearly done, a puzzle streak of 3+ days, or XP waiting), a Monday-morning recap, and a push when a rival takes the lead. Each send is logged per local day (`ReminderLog`), athletes on a pause are skipped, and only athletes with a registered device are considered.
- **No realtime.** No websockets; screens refetch after writes and on pull-to-refresh.
- **Recalculation loads all of an athlete's activities.** Fine for thousands of rows; at larger volumes mastery should become an incrementally maintained ledger.
- **Profile photos are stored in PostgreSQL** (about 50–120 KB each) and served at `/photos/:id`, a random id per upload, without sign-in so images load without headers. There is no report button or moderation queue yet.
- **Staff tooling is API-only.** Content management has endpoints but no admin interface.
- **No email.** No verification, no password reset. A forgotten password cannot currently be recovered.
- **No localisation.** UI strings are English literals.
- **Units.** A metric/imperial preference is stored but the interface shows metric.
- **Web is a development convenience.** Tokens fall back to `localStorage` there; it is not a hardened target.
- **Timezones.** The athlete's calendar day comes from a stored UTC offset set at registration and per activity; it does not follow daylight-saving changes automatically.

**Art**

- The app now ships original painted Human, Wakened, Stoneblood, Galeborn and Emberheart masculine portraits, three painted benchmark heroes, plus Human and Wakened full-body references. Responsive vector fallback remains for ungenerated forms and editor previews. The remaining race and specialization artwork is intentionally not generated yet; see [ART_PIPELINE.md](ART_PIPELINE.md).

**Process**

- The whole codebase went in as a single initial commit on `main` (2026-11-10). Generated native folders (`ios/`, `android/`), `.env` files and build output are git-ignored.
- Dependency versions are the current releases at the time of writing (Expo SDK 58, React Native 0.88, NestJS 12, Prisma 7.10). Prisma's CLI refuses `migrate reset` when run by an AI agent; the integration tests were designed around that by creating a throwaway database per run instead of resetting one.

## Deployment configuration

The Expo project is linked to `@drethesilva/ascensis` (EAS project ID `672974c4-5021-4c79-a1bd-06315668a47d`) and build profiles are defined in `apps/mobile/eas.json`. Production builds still require `EXPO_PUBLIC_API_URL` to be supplied through EAS environment variables.

`render.yaml` defines a production NestJS API and PostgreSQL database with migrations on startup and push delivery enabled. The Render service still needs to be created from the GitHub repository, with `EXPO_ACCESS_TOKEN` supplied as a secret. The mobile production profile must point to that deployed API before store submission.

## Suggested next steps

1. Run the iOS development build on a device with Health data and verify the Apple Health sync end to end; then the same for Android and Health Connect.
2. Have the benchmark tables reviewed; add age grading.
3. Commission the first character reference sheets and register portraits in the manifest.
4. Add email (verification, password reset) and an EAS project for push.
5. Build the staff console: flagged-data review, result verification, content editing.
6. Move mastery to an incremental ledger.
