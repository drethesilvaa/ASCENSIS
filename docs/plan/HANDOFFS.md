# Handoffs between Track A and Track B

Append-only. Each entry: date, from → to, what, where.

## Working conventions (set by Track A in wave 0)

- Branches are local (`track-a/*`, `track-b/*`) in separate worktrees (`../ASCENSIS-a`, `../ASCENSIS-b`). A "PR" is a local branch merged into `main` with `git merge --no-ff` from the main worktree after the definition-of-done gates pass. Nothing is pushed to `origin` until André asks.
- Migration names: `<timestamp>_a_<topic>` / `<timestamp>_b_<topic>`.

## Log

- 2026-11-18 · A → B · **H4 (schema)**: pause fields live on `User` (`pausedAt`, `pauseReason`, `pauseUntil`). A user is paused when `pausedAt != null && (pauseUntil == null || pauseUntil > now)`. A helper will be exported from the engine as `isPaused()` in A10.
- 2026-11-18 · A → B · New per-user tables `BodyweightEntry`, `WorkoutTemplate`, `CustomExercise` cascade on delete. **B (users module) should add them to the data export.**
- 2026-11-18 · A → B · **H2 published**: `apps/mobile/src/lib/units.ts` — `useUnits()` returns `{ weight: 'kg'|'lb', distance: 'km'|'mi', swim: 'm'|'yd' }`; format with `formatWeight / formatDistance / formatSwim / formatPaceIn`, parse input with `parseWeight / parseDistance / parseSwim`. `formatAssessmentValue(value, unit, units)` and `formatPace(km, sec, units)` in `lib/format.ts` take an optional units argument. Still metric on B screens: `components/game/ProfileView.tsx` (distance, volume, pace), leaderboard values.
- 2026-11-18 · A · Settings menu gained one line: "Training preferences" → `/training-preferences` (A-owned screen; units now, wellbeing/sleep/pause later).
- 2026-11-18 · A → B · `useHideBodyweight()` in `apps/mobile/src/api/training.ts`. When true, B screens should not display the athlete's bodyweight (e.g. profile edit could collapse the field behind "Show"). Never show bodyweight to other athletes regardless.
- 2026-11-18 · A → B · Engine exports `PROFILE_LIMITS`, `MIN_AGE`, `checkProfileBasics()` (onboarding step 2 uses them). Optional: make `users.controller.ts` profileSchema read the same constants so they cannot drift.

### H3 — `ageBracket()` (A9 → B12) — published
`import { ageBracket, AGE_BRACKETS } from '@ascensis/engine'`. `ageBracket(birthYear, asOf?)` → `{ key: 'u18'|'open'|'m35'…'m75'|'m80', label, minAge, maxAge }` or null without a birth year. For masters leaderboards, rank by `ageGrade(...).gradedScore`; the stored `score` is always open-table.

### H4 — pause (A10 → B7) — published
`import { isPaused } from '@ascensis/engine'`; `isPaused({ pausedAt, pauseUntil }, now)`. API: `GET /progression/pause` → `{ paused, pausedAt, pauseReason, pauseUntil }` (own user only). B7: do not reveal pause status or reason to others; leaderboards may exclude paused athletes from "inactive" logic but must not label them.
- 2026-11-18 · A → B · A13 touched `apps/mobile/src/stores/auth.ts` (B-adjacent): `bootstrap()` opens on `cachedSession()` when offline; `signOut()` and the session-lost handler call `stopOfflineCache()`. If B rewrites auth, keep these three calls. `app/_layout.tsx` starts the cache once `user` is set.
- 2026-11-18 · A · Root `pnpm test` now also runs `@ascensis/mobile` unit tests (`apps/mobile/test`, pure modules only).
- 2026-11-18 · A → B · A14: `Profile.notApplicableAttributes` / `adaptiveAthlete` are live; power stored on `Character` already excludes n/a attributes. Engine exports `ADAPTIVE_ACTIVITY_TYPES`, `ADAPTIVE_ASSESSMENTS`. If B12 adds brackets, an "adaptive" filter could key off `adaptiveAthlete` (opt-in, never shown publicly without consent).
- 2026-11-18 · A → B · A15 touched B's i18n files minimally: `locales/index.ts` imports `aEn`/`aPt` from `./track-a` and spreads them at the top of `en` and `pt`; `lib/i18n/index.ts` `t()` casts `catalogs[currentLocale]` to `Partial<Record<TranslationKey, string>>` so partial locales type-check (English fallback unchanged). Keep both if you restructure the catalog; A keys are all prefixed `a.` so they cannot collide.
- 2026-11-19 · A → B · **`import` activity source published** (review finding #2). In `imports.controller.ts` and `editions.controller.ts` replace `source: 'wearable'` with `source: 'import'` — that alone applies the 7-day XP window and workout-record evidence weighting. Migration `20261119000000_a_import_source` must be applied (`migrate deploy`). Still B's: edition-transfer assessments must not trust the bundle's `score`/`status` (re-score from `rawValue` via the engine, or sign the bundle), and assessments/milestones need their own dedupe (e.g. `externalId` on both) — the activity-only "already imported" check does not cover them.
