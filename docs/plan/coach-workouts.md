# Coach workouts: coaches send training to their athletes

Status: **phases 1 and 2 built 2026-11-26, uncommitted** (API, app, tests, pt-PT).

Phase 2 as built:
- **Kinds:** ride (power W target), swim (pace per 100 m) and BJJ class (focus, techniques, gi, drilling, rounds), on top of run, strength and hybrid. Targets are checked against the sport.
- **Plans:** `CoachPlan` (migration `20261127130000_coach_plans`). `POST /coach/plans` creates one plan per athlete; workouts land on `startsOn` (a Monday) + (week−1)·7 + day. Ending a plan removes open workouts; done ones stay. Athlete: `GET /me/coach-plans(/:id)`. App: builder `/coaching/plan` (week tabs, per-day items, copy a week to all), `/coaching/plans(/[id])`, athlete `/coach-plans/[id]`.
- **Library:** `CoachLibraryItem` (workout or plan), `/coach/library` CRUD; "Save to my library" on both builders; `/coaching/library`.
- **Organisations:** organisers can send a workout or plan to every member (`organisationId`). Members see it only while they belong; the body names the organisation.
- **Dashboard:** `GET /coach/stats?weeks=4|8|12`, with completion per athlete per week (by due week); app `/coaching/progress`.
- **Today from your coach:** a morning reminder (`coach_workout`, first in the morning slot). The Home card puts today's workout first, then any missed in the last 3 days, then undated ones.
- Tests: `test/coach-plans.e2e-spec.ts` and `pick.spec.ts`.
Target: **before the Coach plan goes on sale** (before `BILLING_ENFORCED=true`). A coach paying €9.99/month should get more than results and promotions; giving training is what coaches expect most.

## What coaches can do today

Invite athletes (one sport each), record competition results and belt promotions (staff verify), and read sessions the athlete chooses to share. No workouts or plans. `WorkoutTemplate` exists but belongs to one athlete only (`apps/api/src/modules/activities/templates.controller.ts`, `apps/mobile/src/components/game/TemplateBar.tsx`).

## Phase 1: send a workout (about 5–7 days)

A coach builds a workout of one of three kinds (**strength**, **run**, **hybrid**) and sends it to one or more athletes they coach. The coach can edit it after sending. The athlete gets a notification, sees it in a "From your coach" list, and starts it in one tap like their own template. When they log it, the coach sees it was done.

### Rules
- Only a **verified** coach relationship (`CoachAttestation.status = 'verified'`) for that athlete. Pending or accepted is not enough.
- Needs the Coach plan (`@RequiresFeature('coach')`), same as the other coach tools. The athlete never pays.
- Three kinds from the start (decided 2026-11-26):
  - **Strength** – exercises with target sets (reps, weight or %, hold), rest. Logs as `strength_training` (same shape and validation as `WorkoutTemplate`).
  - **Run** – a list of steps: warm-up, intervals (`repeat N × { distance or time, target pace or effort }`, recovery), cool-down; or a simple target (e.g. 10 km at easy pace). Logs as `running` (distance, duration, splits are already captured); the athlete sees the steps while logging.
  - **Hybrid** – blocks mixing both: run segments and strength/conditioning stations, with a format (`for time`, `AMRAP n min`, `EMOM n min`, `rounds`). Logs as `wod` (fields label, sets, duration, rounds) or `hiit`.
- Rides, swims and BJJ classes come in phase 2.
- **Coach sees the result of an assigned workout** (decided): the completing session's numbers (sets, distance, time, splits, rounds, RPE, notes) are visible to the coach for that session only, without the general session-sharing consent. The athlete is told this before starting ("Your coach will see this session"). Everything else still needs consent.
- **Edit after sending** (decided): the coach can edit any `assigned` workout; the athlete sees "Updated by your coach" and gets one notification (grouped, at most one per workout per hour). Done or skipped ones are locked.
- Blocked pairs: nothing is delivered (`assertNotBlocked`).
- Ending the relationship (athlete declines later or the coach removes them) hides future assignments; logged sessions stay the athlete's.

### Data
New table `CoachWorkout` (do not reuse `WorkoutTemplate`; ownership and lifecycle differ):

| Field | Notes |
|---|---|
| `id`, `coachId`, `athleteId` | athlete must have a verified relationship with the coach |
| `kind` | `strength` \| `run` \| `hybrid` |
| `name`, `typeKey`, `payload`, `restSec` | `payload` is a zod discriminated union on `kind`: strength = `WorkoutTemplate` payload (share `payloadSchema` and `check()`); run = `{ steps: [...] }` with repeats; hybrid = `{ format, timeCapSec?, blocks: [{ run? , exercises? }] }`. Put the schemas and a `describeWorkout()` text summary in the engine so the API, app and notifications share them |
| `note` | coach's instructions, max 500 chars |
| `dueOn` | optional date |
| `status` | `assigned` → `done` / `skipped` |
| `activityId` | the session that completed it, set when the athlete logs from it |
| `createdAt`, `updatedAt`, `editedAt`, `completedAt` | `editedAt` drives "Updated by your coach" |

Index `[athleteId, status]` and `[coachId, createdAt]`. Cascade on either user's deletion; add to the data export.

### API
- `POST /coach/workouts` (coach) – body: workout + `athleteIds[]` (max 30). Creates one row per athlete, notifies each.
- `GET /coach/workouts?athleteId=` (coach) – what they sent and its status.
- `PATCH /coach/workouts/:id` (coach) – edit while `assigned`; notifies the athlete.
- `DELETE /coach/workouts/:id` (coach) – only while `assigned`.
- `GET /coach/workouts/:id/result` (coach) – the completing session, for that workout only.
- `GET /me/coach-workouts` (athlete) – open ones first, then the last 30 done.
- `POST /me/coach-workouts/:id/skip` (athlete).
- Logging: `POST /activities` accepts an optional `coachWorkoutId`; when it belongs to the athlete and is `assigned`, mark it `done`, link the activity and notify the coach ("Ana did Leg day").

### Notifications
- Athlete: category `social`, "New workout from <coach>", data `{ screen: 'coach-workout', id }` → opens the workout.
- Coach: category `social`, "<athlete> did <workout>", data `{ screen: 'coaching' }`. Grouped per coach per day so a team does not spam.
- Add both screens to `apps/mobile/src/lib/notificationTarget.ts` and pt-PT strings to `packages/engine/src/i18n/pt.ts`.

### App
- **Coach, My athletes tab:** each verified athlete card gets "Send a workout". Plus "Send to several" on the tab.
- **Workout builder screen** (`/coaching/workout`): pick the kind first. Strength reuses the set editor; run gets a step editor (warm-up / repeat / cool-down, distance or time, pace or effort); hybrid gets blocks plus a format picker. Name, note, due date, recipients. Same screen for editing.
- **Athlete:** a "From your coach" strip on the matching logging screen (strength, run, WOD) and on Home when one is open; on Coaching → My coaches, each coach card lists open workouts.
- **Start:** strength opens logging prefilled like `TemplateBar`'s apply (`setsFromTemplate`); run shows the steps above the run log (and in the live tracker if one is running); hybrid shows the blocks and format with a timer. All carry `coachWorkoutId`.
- **Athlete actions:** Start, Skip, "Save to my templates" (copies into `WorkoutTemplate`).
- **Coach view:** per athlete, sent workouts with Done / Skipped / Open and the date; tapping a done one opens its result (planned vs done: sets, splits against target pace, rounds).

### Tests (e2e)
- Unverified relationship → 403/409; no Coach plan → 402 (coming soon while billing off).
- Send to two athletes → two rows, two notifications; blocked athlete gets none.
- Logging with `coachWorkoutId` marks done, links the activity, notifies the coach; another athlete's id is ignored.
- Coach can read the completing session of their own workout without consent, and nothing else.
- Editing: allowed while assigned (athlete notified once), refused when done/skipped or by another coach.
- Each kind validates: unknown exercise, run step without distance or time, hybrid without blocks → 400.
- Account deletion removes rows; data export includes them.

## Phase 2: weekly plans (later, about 1–2 weeks)

- A plan = several workouts over N weeks, with days ("Week 1, Tuesday: Upper body").
- More kinds: rides and swims with targets, BJJ classes with a focus.
- Calendar on the athlete's Home ("Today from your coach"), reminders at the athlete's usual training time (reuse RemindersService caps).
- Coach dashboard: completion rate per athlete per week.
- Coach library: save workouts and plans to reuse across athletes; copy a plan to a whole organisation (fits Organisations academies).

## Decisions (André, 2026-11-26)

1. Coaches **can edit** a workout after sending it (while it is still open).
2. Coaches **can see** the logged numbers of a session done from their workout, without session-sharing consent (that session only).
3. Phase 1 covers **run, strength and hybrid**.
4. **Yes:** when phase 1 ships, add "Send workouts to your athletes" (run, strength and hybrid) to the Coach plan perks (`PAID_FEATURES.coach.perks` in `apps/mobile/src/components/billing/PaidGate.tsx`), the App Store subscription description and the pt-PT strings.
