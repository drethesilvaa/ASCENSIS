# Track A log — Core loop

One entry per work package. Each says what changed, which Persona Report IDs it closes, and what was **not** verified.

## Wave 0 — schema contracts

All Track A schema changes in one additive migration, `20261118200000_a_core_loop`:

- `User.pausedAt / pauseReason / pauseUntil` — pause / modified mode (A10, handoff H4).
- `Profile.weightUnit / distanceUnit / swimUnit` (A1), `hideBodyweightViews` and `restNudgeDismissedAt` (A3), `sleepTargetHours` (A8), `ageGrading` (A9), `notApplicableAttributes` and `adaptiveAthlete` (A14).
- `Activity.indoor / assisted / sessionGroupId` (A6).
- New tables `BodyweightEntry` (A8), `WorkoutTemplate` (A12), `CustomExercise` (A11). All cascade on account deletion.

Not verified: nothing reads these columns yet; behaviour arrives with each WP.

## A1 — Unit preference (F02, D01, I06)

- Engine `util/units.ts`: `resolveUnits`, kg/lb, km/mi, m/yd conversion, `distanceUnitHint` ("13.1 km — did you mean miles?", impossible pace in miles) and `weightUnitHint` (405 kg → lb). Unit-tested.
- API `GET/PATCH /progression/preferences` (system + per-quantity overrides, `resolved` units). E2E-tested.
- Mobile `lib/units.ts` (**handoff H2**): `useUnits()`, `format*/parse*`, `weightIn/distanceIn`. Log form distance (km/mi, swim m/yd), mile splits, pace per mile, "Check the unit" notice; sets editor weights in lb/kg (cell keeps "102." while typing); assessment entry and every result/record/attribute/activity display. New screen **Training preferences** (settings → one menu line).
- Storage stays metric; switching units never changes a score.

Not verified: no browser or device walk of the screens (typecheck and lint only). Leaderboard units and `ProfileView` (B-owned screens) still print metric — handed to B via H2.

## A2 — Live session (F03, F04, I07, I08, I11)

- `stores/liveActivity.ts`: session written to disk (web: localStorage) on every change and restored at launch; wall-clock accounting (`activeSeconds`) so time is correct after a kill. The app-wide "ACTIVE" banner therefore reappears after relaunch.
- Pause / resume; paused time is excluded from the logged duration and from the lock-screen widget (start instant shifted by paused time).
- Finish: the slider is now an accessible button (label, hint, `activate` action for VoiceOver/TalkBack) and a plain **Finish** button sits beside **Pause**.
- Activity picker: search over every timed activity type plus "All N activities", instead of 12 fixed chips.
- A session older than 6 h on reopening shows "Still running from earlier" with Discard.

Not verified: app kill and relaunch on iOS/Android (file-system branch), VoiceOver/TalkBack actions, widget display while paused. Typecheck and lint only.

## A3 — Wellbeing guardrails (F15, closes D14 sev 1)

- Engine `wellbeing/signals.ts`: `wellbeingSignals()` — *rest day* after 10 consecutive training days or ≥ 15 h in 7 days; *big day* check-in at 4 sessions in a day; *fuel* note when ≥ 3 training days this week have a single, single-item meal log. Under-18 thresholds are stricter (7 days, 10 h, 3 sessions, 2 days). Signals never touch XP, scores or anything others see. Unit-tested.
- API `GET /progression/wellbeing` (signals, resource, hide flag), `POST /progression/wellbeing/dismiss` (quiet for 3 days); `hideBodyweightViews` in `PATCH /progression/preferences`. E2E-tested, including "XP unchanged".
- Mobile: `WellbeingCard` on the dashboard (calm colour, one at a time, "Thanks, I'm fine", resource button where relevant); Training preferences → Wellbeing toggle and resource link; `useHideBodyweight()` for A8 and B screens.
- **Default to review (André):** resource link is `https://findahelpline.com` (international helpline directory). Thresholds are judgement calls, not clinical guidance.

Not verified: copy has not been reviewed by a clinician; no device walk. `hideBodyweightViews` currently hides bodyweight on A screens only (bodyweight history arrives in A8); B's profile edit screen still shows the field — handed to B.

## A4 — Value-first onboarding (F21, I12, I04)

- Engine `config/profile.ts`: `PROFILE_LIMITS`, `MIN_AGE`, `checkProfileBasics()` — the same limits the API enforces (birth year 1920…now−13, height 90–250 cm, bodyweight 30–300 kg). Unit-tested.
- Onboarding step 2 ("About you"): validates on **Continue** with those limits and shows the field messages there; adds a Units choice (kg·cm·km / lb·in·mi) that is converted to metric and saved as `units` with onboarding. If the server still rejects a step-2 field on step 3, the athlete is taken back to step 2 with the message; the step-3 banner lists the real issues instead of "Request validation failed".
- Permission sheet waits until the first activity is logged (copy: "First one logged — nice"), so nothing is asked before the app has shown value.

Not verified: permission flow on a device (the sheet is native-only). The API's own limits live in B's `users.controller.ts`; B could import `PROFILE_LIMITS` to keep one source (handoff).

## A5 — Real XP reason and daily-cap meter (F16, I10, D08, D09)

- Engine `xp/explain.ts`: `explainActivityXp()` (ledger reason, or a plain reason when nothing was awarded: flagged, duplicate, second meal log, water below target, non-XP types) and `xpDayMeter()`. Unit-tested.
- API: every activity create/update response now carries `xpExplanation` and `xpDay` (training XP vs 300 cap, rest-and-fuel XP vs 60, sessions today, next-session multiplier); the overview carries `xpDay`. E2E: third session explained, second meal explained, meter on overview.
- Mobile: the result screen shows "+N XP — <reason>" or "Recorded, without XP — <reason>" plus today's totals; dashboard "This week" card shows a training-XP meter and what the next session would pay; activity detail explains a missing ledger entry.

Not verified: no browser/device walk of the new result notice and meter.

## A6 — Log the week, repeat last, brick sessions, indoor/assisted (F18, H02, F19, D20; eases D08, D09)

- Engine: `ActivityInput.indoor / assisted / sessionGroupId`. Legs sharing a `sessionGroupId` take one XP session slot (a swim-bike-run is one session, not three). Assisted sessions produce no evidence or records and are never speed-flagged (ceiling 60 km/h). Indoor rides make no distance evidence. Unit-tested.
- API: `POST /activities/batch` (`items[]` up to 21, optional `brick: true` with 2–6 training legs → shared session group). One transaction, one recalculation; a bad entry aborts the batch and the error names `itemIndex`. `GET /activities/last?typeKey=` returns the latest session with sets. Create/update accept `indoor`/`assisted`. E2E-tested (week, abort with index, brick paid as one session, non-training leg refused, e-bike without evidence, last session).
- Mobile: log form gets Indoor/Pool and E-bike toggles, **Repeat last session**, and a countdown under a custom date ("Earns XP if logged within N more days"). New sheets **Log the week** (`/log/week`: day chips, type chips, duration, distance, "Same again, the day before") and **Brick / multi-sport** (`/log/brick`), linked from the log picker.

Not verified: no device/browser walk of the new sheets. Brick legs are timed back to back from "finished N minutes ago"; exact leg start times are not editable yet.

## A7 — Distance-dependent speed ceilings, raw results, timezone refresh (I18, D21, I15)

- Engine `config/pace.ts`: world-record speed curves by distance for running and swimming, interpolated on log-distance. Faster than record × 1.04 → rejected; faster than record × 0.86 → held for review. The message now says **"very fast — close to world-class"**, not "elite" (code stays `speed_elite` for compatibility). Result: a 14:59 5 K is accepted, a 28:00 10 K is still held, 100 km in 4 h is rejected. Other types keep their fixed limits. Unit-tested.
- I15: `services/timezone.ts` refreshes `utcOffsetMinutes` and the IANA `timezone` through `PATCH /me/profile` on launch and on every foreground, so "today" follows travel and daylight-saving changes.
- D21 (raw beside scores): A screens already show the raw value next to each score (result screen, assessments list, attribute evidence, activity evidence). No change needed; leaderboards are B's.

Not verified: the timezone refresh on a device crossing a zone. Curves use open men's records, so the "very fast" flag is relatively lenient for women — a deliberate, conservative choice to flag fewer honest results; review with the benchmark tables. IANA zone per activity is not stored (no schema change made).

## A8 — Bodyweight history, personal sleep target, steps (F20, F22, F23, D12, D13, D16)

- **Bodyweight** (D12): `GET/POST/DELETE /progression/bodyweight`. Results relative to bodyweight are scored against the weight in force on their day (`weightAt`: latest entry on/before, else earliest entry, else profile) — in activity-derived evidence and in manual assessments. Adding or removing an entry re-scores the results it covers and recalculates. The first entry seeds the history with the profile's current weight, so a backdated weigh-in describes the past without changing today's weight; the newest entry becomes the profile's current weight. E2E-tested (re-score up and back, ownership, limits). Mobile **Bodyweight** screen (weigh-ins with deltas, another-day entry, delete), reached from Training preferences, and hidden when "Hide bodyweight views" is on.
- **Sleep target** (D13): `Profile.sleepTargetHours` (6–10 h) → band target − 0.5 h … target + 1.5 h for XP, the sleep-consistency attribute and sleep quests. Applies from today (only today is recomputed, so it cannot be used to re-price past nights). Chips in Training preferences.
- **Steps** (D16): light-activity tier — 4,000 / 7,000 / 10,000 steps pay 5 / 10 / 15 XP once a day, inside the lifestyle cap; new quest objective `step_days` and daily quest "Tread the long road" (7,000 steps); `steps` field on the Daily steps form (validated ≤ 120,000); staff content API accepts `step_days`.
- Engine unit tests for band, step tiers and quest safety.

Not verified: no device/browser walk. "Light activity relative to the person's baseline" is implemented as fixed tiers, not a personal baseline. Touched `content/content.controller.ts` (unowned) with one additive line for the new objective kind. Sleep quest copy updated in seed content; existing databases pick it up on the next seed.

## A9 — Age grading (F07, I05, D03)

- Engine `assessments/age.ts`: `ageFactor`, `ageGrade` (graded value re-scored on the open tables), `ageBracket` / `AGE_BRACKETS` (H3). Families: endurance, sprint, strength (juniors graded up on strength only), general; ratings/levels never graded.
- API: `ageGraded` returned beside `score` on `POST /assessments` and on attribute evidence; never stored, never used for attributes/power/rank. Off via `ageGrading` preference; self-reported results are not graded.
- Mobile: age-graded score on the result card and evidence rows ("AG"), toggle in Training preferences, onboarding copy saying scores use open tables and power never drops by age alone.

**Flag for André:** factors are PLACEHOLDERS (`AGE_GRADING_VERSION = '0.1-unreviewed'`), shaped on WMA and McCulloch/Foster curves; need coach/sports-science review. Default chosen: grading on, shown beside (not replacing) the raw score.
Not verified: no device walk; age is by birth year only (profile has no birth date), so it can be up to a year off.

## A10 — Pause / modified mode (F12, D10; H4)

- Engine `pause/pause.ts`: `isPaused()` (H4 rule), `pausedMsBetween`, `freezeEvidence` (evidence moved forward by the pause after it, so confidence ages on active time only; real dates mapped back in results), `isGentleQuest` (steps, sleep, habits, rest, recovery/walking minutes; never tests or records). `ProgressionInput.pauses`.
- API `GET/POST/DELETE /progression/pause` (reason injury | illness | pregnancy | postpartum | other, optional end date). Finished pauses are kept as `pause_ended` progression events (marked seen, not celebrated) — no extra table. Recalculation feeds all pause intervals to the engine and offers only gentle quests while paused.
- Mobile: Pause screen (reason, length, end), entry in Training preferences, a "Paused — your progress is held" card on the dashboard in place of wellbeing nudges.

Defaults chosen (flag for André): reason is never shown to others, nor is the fact of being paused (B7 should keep it that way on profiles/leaderboards); quests already assigned before the pause run out normally rather than being withdrawn; XP and streak-free design unchanged. Lifestyle attributes (sleep, nutrition) keep their normal windows while paused.
Not verified: no device walk; the time freeze is engine-tested, only the quest filter and pause lifecycle are e2e-tested.

## A11 — More sports, exercises, custom exercises, judo/wrestling/karate (F09, I17, D04, D19)

- Engine: disciplines `judo` (7-step grade ladder), `wrestling`, `karate` (8-step ladder) with specialization attributes, rating assessments and `judo_belt` / `karate_belt`; activity types judo, wrestling, karate, rowing, climbing, volleyball, rugby, handball, skiing, surfing, dance, yoga (with HealthKit / Health Connect mappings; yoga moved off `mobility`). 43 more exercises. Combat universe lists the new disciplines. `isLadderAssessment()` replaces the `bjj_belt` special cases (API + mobile).
- Custom exercises: key `custom:<group>:<mode>:<slug>` parsed by `getExercise`, so sets validate everywhere and give records (no benchmark evidence). API `GET/POST/PATCH/DELETE /catalog/exercises/custom` (create is idempotent by name/key). Mobile store syncs with the server, caches on disk/web, creates offline with the same key and uploads later — including pre-A11 local-only `custom_…` exercises, which the server used to reject.
- Tests: engine catalog test; e2e for custom exercise lifecycle, judo grade milestone, ladder assessments rejected as direct results, new sports accepted.

**Flag for André:** judo/karate belt colours are one common progression (federations and styles differ); grade anchors are placeholders like the other ladders. Default: karate leaves the "Striking" path; existing karate sessions logged as `martial_arts` stay there.
Touched outside A's list: `(app)/milestones.tsx` (hide stripes when a ladder has none), `app/_layout.tsx` (reload custom exercises on sign-in), `stores/exercises.ts`, `components/ui/Icon.tsx` (icons for new types). Not verified: no device walk; renaming a custom exercise does not relabel old records (labels come from the key).

## A12 — Workout templates, last-session numbers, rest timer (F10, H01)

- API `GET/POST/PATCH/DELETE /activities/templates` (sets-based types only, exercises validated, unique name per athlete, `used: true` stamps `lastUsedAt` for ordering) and `GET /activities/exercises/last?keys=` (working sets from the latest session of each exercise). `TemplatesController` is registered before `ActivitiesController` so its static routes win over `:id`. E2E-tested.
- Mobile `TemplateBar` (apply / save current sets / delete) on the log form and in the live session; SetsEditor pre-fills a newly picked exercise with last time's working sets ("Pre-filled from <date>"); live session gets a wall-clock rest timer (template's `restSec`, else 90 s; ±15 s, skip).
Default chosen: rest timer only in the live session, not on the after-the-fact log form. Not verified: no device walk; no haptic/sound at the end of rest (needs a device check); pre-fill overwrites edits made during the ~100 ms lookup.

## A13 — Offline cache, queued edits/deletes/claims, offline banner (F24, I14)

- `services/offlineCache.ts`: successful queries for the main screens (dashboard, quests, history, records, preferences, templates…) are written to disk/web storage with the account id and the session, and restored on launch (marked old, so they refetch online). Wiped on sign-out and session loss; ignored for another account or after 14 days.
- Offline launch: `stores/auth.ts` opens on the cached session when the server cannot be reached (else the existing retry screen). **Touched a B-adjacent file — two lines; see HANDOFFS.**
- Outbox generalised: `kind` log | edit | delete | claim with method/path/label; old entries still send as new logs. A later edit replaces a queued edit of the same record; a 404 on a queued delete counts as done. `useQueuedMutation` wraps delete (activity detail), claim (dashboard, quests) and the edit path of the log form.
- `stores/connectivity.ts` (offline when a query fails with a network error, online on the next success — no native module) + `OfflineBanner` on dashboard and quests ("Offline — showing your last saved data", waiting count, Retry). Settings lists queued changes by label.
- Tests: pure rules in `stores/outbox-rules.ts` with the first mobile unit tests (`apps/mobile/test`, vitest; root `pnpm test` now runs them).

Defaults chosen: a queued quest claim that the server later refuses (e.g. the quest expired) shows as refused in Settings; nothing is credited until the server accepts. Not verified: no device/airplane-mode walk; restoring the cache and the offline launch path are untested beyond typecheck.

## A14 — Adaptive-athlete model (F13, D11)

- Engine `config/adaptive.ts`: `validNotApplicable` / `notApplicableIssues` (core + specialization attributes only, at least `MIN_APPLICABLE_CORE` = 3 core stay counted). `ProgressionInput.notApplicable`: such attributes get weight 0 in power (shown as "Not applicable — not counted"), are dropped from rank/evolution "N core attributes at X+" counts (required count capped at what applies), a race that requires one uses the best applicable attribute instead, class affinities re-weight without them, potential uses applicable core only, and no retest prompts. Six seated/adaptive tests on the same indicators as the standing ones (6-minute push, arm crank, 20 m wheelchair sprint, seated med-ball throw, back scratch, seated reach) and eight adaptive sports (wheelchair racing, handcycling, wheelchair basketball/rugby, sitting volleyball, boccia, para swimming, seated strength). Adaptive types never create running/cycling/swimming benchmark evidence (derive is keyed by type).
- API: `adaptiveAthlete` and `notApplicableAttributes` on `/progression/preferences` (validated; change recalculates); recalculation passes the list to the engine. E2E-tested.
- Mobile: "Adaptive athlete" section in Training preferences (toggle + attribute chips), seated tests first with a "Seated" pill and n/a attributes collapsed on Assessments, an "Adaptive sports" group on the log picker.

**Flag for André:** seated-test anchors are PLACEHOLDERS pending para-sport review; default substitution rule for evolution attribute requirements (best applicable attribute) is a product call. Not verified: no device walk; leaderboards (B) still compare adaptive athletes with everyone — a separate adaptive bracket is B's call.

## A15 — i18n extraction for A-owned screens (F16 groundwork)

- `apps/mobile/src/locales/track-a.ts`: 524 keys `a.<screen>.<name>`, English complete, **Portuguese (pt-PT) for every key**; es/fr/de/ar fall back to English. Spread into B's `catalogs.en` / `catalogs.pt` (seam edit: one import + two spreads in `locales/index.ts`) and `t()` reads locales as partial (one-line cast in `lib/i18n/index.ts`) — see HANDOFFS.
- Converted to `useT()`: training preferences, pause, bodyweight, log picker, log form, log the week, brick, live session, activity detail, assessments (list + record), attribute detail, dashboard, quests (offline notice), onboarding (setup), SetsEditor, TemplateBar, PermissionsPrompt, OfflineBanner, WellbeingCard. Stored values stay English (meal names, recovery label chips write the shown text as a free label).
- Test `apps/mobile/test/i18n-catalog.test.ts`: translations use known keys with the same `{placeholders}`, PT covers every key, key shape.

Defaults chosen: pt-PT register ("tu"), matching B's auth strings; plurals use "(s)" forms rather than a plural engine. **Flag for André:** es/fr/de/ar translations of A strings and a native-speaker pass on PT are pending. Not verified: no device walk in PT; strings that come from the engine/API (wellbeing signals, XP reasons, validation messages, activity/exercise/assessment names, rank names, `confidenceLabel`/`sourceLabel` in `lib/`) are still English — they need server-side or catalogue-level localisation; edition copy (`copy.*` in setup) untouched.

## Review follow-up — `import` activity source (for B's CSV import and edition transfer)

- Engine: `ActivitySource` gains `'import'` (an uploaded file). `activities/sources.ts`: `PERSON_ENTERED_SOURCES = ['manual', 'import']`, `isPersonEntered`, `isBackdatedForXp(source, days, limit)`, `evidenceSourceForActivity(source, structured)`. The 7-day XP window (`xp/compute.ts`) and the personal-record XP rule (`progression/xp-sync.ts`) now apply to imports; derived evidence from an import is `workout_record` (sets) or `manual_activity`, never `wearable_import`.
- Schema: enum value `import` (migration `20261119000000_a_import_source`, `ALTER TYPE … ADD VALUE`). Mobile type + "Imported file" label.
- Tests: engine `import-source.test.ts`; e2e `import-source.e2e-spec.ts` (30-day-old import: 0 XP, workout_record evidence; 1-day-old import: XP paid).

Defaults chosen: imports are **not** flagged "held for review" for being old (history is old by nature; it already earns no XP), and like device data their measurements cannot be edited after import (notes can). Not verified: B's controllers still send `source: 'wearable'` until B switches them.
