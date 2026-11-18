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
