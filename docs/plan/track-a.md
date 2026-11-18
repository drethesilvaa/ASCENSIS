# Track A log — Core loop

One entry per work package. Each says what changed, which Persona Report IDs it closes, and what was **not** verified.

## Wave 0 — schema contracts

All Track A schema changes in one additive migration, `20261118200000_a_core_loop`:

- `User.pausedAt / pauseReason / pauseUntil` — pause / modified mode (A10, handoff H4).
- `Profile.weightUnit / distanceUnit / swimUnit` (A1), `hideBodyweightViews` and `restNudgeDismissedAt` (A3), `sleepTargetHours` (A8), `ageGrading` (A9), `notApplicableAttributes` and `adaptiveAthlete` (A14).
- `Activity.indoor / assisted / sessionGroupId` (A6).
- New tables `BodyweightEntry` (A8), `WorkoutTemplate` (A12), `CustomExercise` (A11). All cascade on account deletion.

Not verified: nothing reads these columns yet; behaviour arrives with each WP.
