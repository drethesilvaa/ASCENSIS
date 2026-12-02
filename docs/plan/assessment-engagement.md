# Assessment engagement: implementation plan

Status: **Phases 0 and 1 built** (2026-12-02, this branch, not pushed or deployed). Phases 2–5 not started.
Source: [ASSESSMENT_ENGAGEMENT_AUDIT.md](../ASSESSMENT_ENGAGEMENT_AUDIT.md). Recommendation numbers (R1–R11) and event names come from there.
Why: athletes reach Intermediate and above only with tests, but no daily screen asks for one, the test screen hides its reward, and nothing measures where athletes drop off.

## Before starting

- **Parallel work touches the same files.** Other sessions are editing the sport hubs (`sports/[sport].tsx`), the profile page (`(tabs)/character.tsx`, `AttributesPanel`) and the live-session forms (`components/live/*`, `log/[type].tsx`). Build this in its own worktree, branched from `main` *after* those land, or rebase before Phase 2. Phase 1 and the engine step touch only files those sessions don't.
- **How each piece ships:**
  - Mobile-only steps: an EAS update to binaries on the current fingerprint. Builds 20 / 18 and older stay on runtime 1.0.0 and get nothing (STATUS.md, 2026-12-01).
  - Engine changes the API uses (XP rule, quest rules): an API deploy as well.
  - Push reminders (Phase 4) need the API deploy before they do anything.
- Test with a local account (register, set `emailVerifiedAt`, log in again) and the Expo web build against `localhost:3333`. Never against production.

## Decisions (defaults; change before building if needed)

| Question | Default |
|---|---|
| Which test does "Unlock" open per attribute | A fixed `STARTER_TEST` map: no equipment, standardized. Strength → `max_pushups`, Endurance → `max_pushups`, Speed → `sprint_20m`, Agility → `shuttle_5_10_5`, Mobility → `deep_squat_hold`, Explosiveness → `broad_jump`, Coordination → `single_leg_balance`, Recovery → `resting_hr`. Adaptive athletes get the seated equivalents. Specialization attributes fall back to the first `suggestedAssessments` entry |
| Baseline battery | `single_leg_balance`, `deep_squat_hold`, `broad_jump`, `plank_hold`, `max_pushups`, `resting_hr` (in that order; resting HR prefilled from Health if a reading from the last 7 days exists). Adaptive: `seated_balance_reach`, `back_scratch`, `seated_med_ball_throw`, `dead_hang`, `push_6min`, `resting_hr` |
| XP cap on baseline day (3 per day) | **Exempt the first baseline**: the server pays XP for up to 6 tests the first time an athlete completes 3+ baseline tests in one day. Each test is still paid once per 28 days. Rule lives in the engine (`XP_RULES.assessment.baselineMaxPerDay: 6`), applied once per athlete |
| Can the baseline be paused | Yes. Progress is kept on the device (results already posted stay posted). "Resume baseline" until done or dismissed |
| Onboarding | No new mandatory step. Change the intro copy and add a Home card for days 0–14 |
| Home card dismissal | "Not now" hides it for 3 days; dismissing twice hides it for good. Stored on the device |
| Derived → test confirmation (R8) | Prefills the test form from the run. The athlete must confirm "all-out effort", and the result posts as `standardized_test`. The derived `workout_record` evidence stays; the engine already corroborates them |
| Retest reminder frequency | At most one `retest_due` push per athlete per 7 days, evening slot, lowest priority, `progress` notification category |
| Feed item for a test result | Off by default. Uses the existing "share recent activities" privacy setting plus its own toggle |
| Share card | A new `assessment` style in `ShareCard.tsx`, with no health values beyond the result the athlete chose to share |

## Built so far (Phases 0–1)

- **Engine:**
  - `config/assessment-guide.ts`: `TEST_LOGISTICS` (equipment + minutes for all 82 types), `NO_EQUIPMENT`, `STARTER_TEST`, `STARTER_TEST_ADAPTIVE`, `BASELINE_BATTERY`, `BASELINE_BATTERY_ADAPTIVE`.
  - `assessments/suggest.ts`: `attributesForAssessment`, `starterTestFor`, `baselineBattery`, `rankTestGap`, `testRewardPreview`.
  - Tests in `test/assessment-suggest.test.ts`.
- **Mobile:**
  - `lib/testLinks.ts` (pure: `testHref`, `catalogueHref`, `surfaceOf`).
  - `lib/assessmentLinks.ts` (`useStarterTest`, `usePromptSeen`, `PromptSeen`, `trackPromptTap`).
  - New events `assessment_prompt_seen`, `assessment_prompt_tapped`, `assessment_opened`, `assessment_abandoned`; `assessment_recorded` now carries `from` and `firstTime`.
  - Every existing link into assessments passes `from`. The catalogue reads `from` (passed on to the test it opens) and `filter`.
- **Moved to later phases:**
  - `XP_RULES.assessment.baselineMaxPerDay` and its version bump go to Phase 3, with the server code that uses it. Adding an unused rule would bump `XP_RULES_VERSION` for nothing.
  - `baselineHref` waits for the baseline route (Phase 3).
  - The timer, baseline, share and reminder events are added with the features that fire them.
- **Not done:** the production "before" query (André runs it). Events only send from release builds with analytics consent, so nothing was seen in PostHog.

## Built so far (Phase 2)

- API catalogue fields `lastXpAt`, `standardizedOnRecord`, `xpPaidToday`, with e2e tests.
- `TestReward.tsx` (`WhatYouGet`, `TestChanges`), `useNextUnlock`, "Unlock" on rings, attribute panel, sport hubs, profile potential and Power; Home rank gate; tappable `RequirementList`; inbox unlock card; catalogue dedupe, no-equipment filter, minutes, "Start here".
- Changed from the plan: R11 turned out to be one pt plural bug, not a batch of untranslated strings (see audit §1.3, corrected).
- Not done: the `AssessmentInput` extraction mentioned for Phase 3 is still with Phase 3.

## Built so far (Phase 3)

- Engine rule and API exemption as planned, with `baselineXpOpen` in the catalogue so the intro states the XP honestly.
- Baseline route, `AssessmentInput`, `TestTimer`, `StartCountdown`, `stores/baseline` + `lib/baselineProgress`, `BaselineCard` / `BaselineNudge`, catalogue header, intro copy, `baselineHref`.
- Changed from the plan:
  - The post-session line shows once per account and device in the first 14 days (not by counting sessions).
  - A health-app resting heart rate is prefilled as an estimate, since a watch reading is not the counted-pulse protocol.
  - The summary shows rings with "? → value" rather than an animated fill (the layout animation broke on web).
  - Share stays with Phase 5.

## Built so far (Phase 4)

- Engine `assessments/suggest.ts`: `dueRetests` (taken standardized tests past `retestDays`, most overdue first) and `testQuestDue`, `TEST_QUEST_KEY`.
- R6 in `quest-sync.ts`: `weekly_assessment` left the random pool; it takes one of the 4 weekly slots when the athlete has no standardized result (any level) or a test is due. The weekly set is drawn once a week, so a test that falls due mid-week shows up the following week.
- R6 in the app: `useTestTarget` (`lib/assessmentLinks.ts`) and `objectiveAction(objective, testTarget)`: the quest's Test button opens the baseline (fewer than 3 standardized core attributes), else the most overdue test, else the catalogue.
- R7: evening reminder `retest_due`, last in the evening order, at most once in 7 days, off with the reminder preference. Words: "Max push-ups test ready" / "It's been 3 weeks. Retest to see if you've moved and earn +40 XP." (no XP clause while the 28-day XP cooldown runs), pt in `pt.ts`. The push opens the test with `from=push` and fires `retest_reminder_opened`.
- Changed from the plan:
  - Only the "due" reason: stale attributes almost always have an overdue test, and `conflicting_evidence` / `returning_discipline` were left out to keep it to one simple sentence. `reason` is always `due` for now.

## Built so far (Phase 5)

- R8:
  - Engine `confirmableResult` picks the session value worth confirming (race distance first, then swims, FTP, bodyweight maxes).
  - The activity detail shows "That run counts as a 5 km in 27:39. Was it all-out? Record it as a test."
  - The test screen opens prefilled (`prefill`, `at`, `activityId`), dated to the session, with a required "all-out on a flat course" / "max effort" switch. The note "Confirmed from a logged session on {date}" goes to staff.
  - "From training · provisional" appears on the catalogue row and the test screen. The attribute detail adds "Confirm with a test".
- R9:
  - Profile `publicTestResults`: Settings → Privacy → "Share test results", off by default; migration `20261202150000_public_test_results`.
  - Feed: `include=daily,tests` adds `kind: 'test'` items (standardized or verified-competition results, accepted or verified, never the raw value). Older builds sending `include=daily` see nothing new.
  - `GET /assessments/:typeKey/friends`: count and latest score of sharing friends. Muted or blocked friends and strangers are left out; unknown or non-standardized tests return 404.
  - The test screen line "{n} friends have taken this test" expands to their scores.
  - Share card `kind: 'assessment'` (score, result, attribute, age-graded line) on the result screen and the baseline summary, tracked as `assessment_shared`.
- Changed from the plan:
  - Estimated 1RMs are not offered for confirmation: a typed-in lift is never standardized, so confirming it would not change its weight.
  - There is no attribute leaderboard to open, so the friends line expands their scores in place.
  - The "test duel" is not built: challenges count progress toward a target and rivalries compare fixed metrics, so "higher score wins" needs engine rules. It is scoped as its own task.

## Built so far (Phase 5.2: test duel)

- A rivalry with metric `test` plus `Rivalry.testKey`, fixed at 7 days, between accepted friends only (checked when sent and when accepted).
- Engine `TEST_DUEL`, `duelScore`, `duelWinner`: each side's score is the best whole-number score from a standardized or verified-competition result (accepted or verified) of that test inside the week. With no result the score is 0. Equal scores draw.
- Scores only (`pts`), never raw values, as with `publicTestResults`.
- App: "Duel a friend" on the test screen next to the friends line, a `rivalries/duel` picker, and "Take the test" on the live duel.

## Phase 0: shared building blocks (engine + mobile helpers, about 0.5 day)

Lands first; everything below uses it. No UI change, so it can merge early.

**Engine (`packages/engine/src`)**
- `config/assessments.ts`:
  - `STARTER_TEST: Record<coreAttributeKey, string>` and `STARTER_TEST_ADAPTIVE`.
  - `BASELINE_BATTERY` and `BASELINE_BATTERY_ADAPTIVE` (ordered keys).
  - `EQUIPMENT: Record<typeKey, 'none' | 'tape' | 'bar' | 'space' | 'track' | 'device'>` and `MINUTES: Record<typeKey, number>`, for the catalogue chips and the baseline intro. Fill all 82 types. A test checks every key has both.
- New `assessments/suggest.ts`:
  - `starterTestFor(attributeKey, { adaptive, notApplicable })`.
  - `testRewardPreview({ typeKey, lastPaidAt, paidToday, overview })` returns `{ xp, xpInDays, attributes: { key, name, current }[], rankGate: { rankKey, have, need } | null, potentialLeft: number }`. Pure, so the mobile preview and the API agree.
  - `rankTestGap(rank.next)` returns the `standardized_assessments` requirement when it is the first unmet one.
- `config/xp.ts`: `assessment.baselineMaxPerDay: 6`, and bump `XP_RULES_VERSION`.
- Export the above from `index.ts`, then `pnpm build`.
- Tests:
  - `packages/engine/test/assessment-suggest.test.ts`: every core attribute has a starter test; adaptive swaps; preview cooldown maths; rank gap.
  - A test that every `BASELINE_BATTERY` key exists and is standardized.

**Mobile**
- `src/lib/assessmentLinks.ts`: `testHref(typeKey, from)` returns `{ pathname: '/assessments/[type]', params: { type, from } }`, plus a `baselineHref(from)` helper. Every link added below goes through these, so `from` is never forgotten.
- `src/api/hooks.ts`: `useStarterTest(attributeKey)`, built from `useOverview` + `useTrainingPreferences`.

## Phase 1: measure first (R-measure, about 0.5 day, mobile EAS update)

Ship before the UI changes, so there is a "before" week to compare against.

- `services/monitoring.ts`:
  - Add `assessment_prompt_seen`, `assessment_prompt_tapped`, `assessment_opened`, `assessment_abandoned`, `assessment_timer_started`, `baseline_started`, `baseline_step`, `baseline_completed`, `assessment_shared` and `retest_reminder_opened` to `AnalyticsEvent`.
  - The `WRITES` entry for `POST /assessments` reads `from`, `firstTime` and `inBaseline` from the body (sent by the client; `createSchema` in `assessments.controller.ts` is a plain `z.object`, which strips unknown keys, so the API ignores them).
- New hook `src/lib/usePromptSeen.ts`: fires `assessment_prompt_seen` once per surface per app session.
- `assessments/[type].tsx`:
  - Read `from` from params.
  - `assessment_opened` on mount, with `firstTime = !latest`.
  - `assessment_abandoned` on unmount when nothing was recorded, with `hadValue`.
- Existing links into `/assessments` (character, sport hubs, heroes, classes, leaderboards, objectives, notifications) pass `from` via `testHref` / `baselineHref`.
- Write the baseline query from the audit (§4.3) into `docs/PRODUCTION_READINESS.md` → "metrics to check", and run it once on production (André) for the "before" number.
- Check: `pnpm --filter mobile typecheck lint test`. The `monitoring` events do not fire on web (`enabled` is off there), so check the calls with a unit test on `trackWrite` props.

## Phase 2: the quick wins (R1, R3, R4, R10, R11, about 2 days, mobile EAS update)

### 2.1 R3: reward before and after (`assessments/[type].tsx`)
- Under the status card: a "What you get" card from `testRewardPreview`, showing XP (or "XP again in N days"), the attributes it unlocks or updates, the rank gate line, and potential.
- Last-paid date: add `lastXpAt` to each catalogue entry in `GET /assessments/catalog` (API, one query on `XpEntry` grouped by `detail.typeKey`). Until the API deploys, the preview falls back to `latest.measuredAt`.
- Result screen:
  - The headline is the attribute change. Diff the overview from before the mutation (cached) against `progress`, or have the API return `attributesBefore/After` for the affected keys; the second is cleaner, at the cost of a small API change.
  - Then the rank-up line when `progress.events` has `rank_up`.
  - Then power.
- Move the self-report cap explanation above the Protocol/Estimate switch (R10).
- New copy on this screen goes through `t()` (R11).

### 2.2 R1: "Unlock" on every untested attribute
- `components/game/AttributesPanel.tsx`: a ring with `current === null` gets a lock glyph and the "Unlock" label, and opens `testHref(starterTestFor(key), 'profile_ring')`. It fires `prompt_seen` / `prompt_tapped`. Tested rings keep opening `/attributes/[key]`.
- `sports/[sport].tsx` `Scores` and `Balance`: each "Not tested" row becomes its own `Pressable` with "Unlock · 2 min" opening the starter test. The card tap stays on `/power`. Replace the Hybrid "Open assessments" button with the starter test for the missing side.
- `power.tsx`: add a button to the uncharted potential block (→ baseline once Phase 3 lands; until then, the first starter test of an untested attribute).
- `(tabs)/character.tsx`: the "Assess" button next to `potentialHint` opens the same target.

### 2.3 R4: the rank gate
- `(tabs)/index.tsx`: when `rankTestGap(o.rank.next)` is set, the rank row detail reads "1 test away from {rank}" instead of `a.dash.next`, and taps into the starter or baseline target. This applies in both places the rank shows (hero card and `RankRow`).
- `components/game/index.tsx` `RequirementList`: add an optional `onPress` per key. In `power.tsx`, wire `standardized_assessments` → baseline/starter test and `core_attributes` → catalogue with `filter=new`. The catalogue reads an initial `filter` param.
- Under the requirement list, the line "Training alone gets you to Active. From Intermediate up, ranks are earned with tests."

### 2.4 R10: small fixes
- `notifications.tsx` `RightNow`: show `never_assessed` too while fewer than 3 core attributes have standardized evidence, as one card ("Unlock your profile") opening the baseline/starter test. Do not list every never-assessed attribute.
- Catalogue (`assessments/index.tsx`):
  - Show each test once, under its first indicator's attribute, with "also {attribute}" chips.
  - Add a "No equipment" chip filter from `EQUIPMENT`.
  - Add a minutes label per row from `MINUTES`.
  - Read the `filter` param.

### 2.5 R11: strings
- *Corrected:* the strings the audit first listed are already translated through `packages/engine/src/i18n/pt.ts` (`<T>` and `Button` look up exact English text). The real fix is `potentialHint`'s pt plural ("avaliaçãos"): replaced by `a.potential.one` / `a.potential.many`.
- New Phase 2 copy lives in `locales/track-a.ts` (en, then pt). `test/i18n-catalog.test.ts` enforces matching key sets.
- pt-PT: "a/na Ascensis". Check the rank names against `aRealityPt`.

**Check Phase 2:** typecheck, lint, unit tests; web build at 375 px, dark and light, en and pt, as a fresh athlete and as one with 3 runs. Screens: Home, Profile, running hub, hybrid hub, power, the catalogue with the filter param, the push-up test before and after recording.

## Phase 3: the baseline flow (R2, R5, about 3 days, mobile EAS update + API deploy for the XP exemption)

### 3.1 API / engine
- `assessments.controller.ts` `awardXp`: accept `inBaseline: true` in the body (zod optional). When the athlete has never been paid a baseline exemption (`XpEntry` with `detail.baseline = true` absent), the daily cap is `baselineMaxPerDay` instead of `maxPerDay`; mark those entries `detail: { typeKey, baseline: true }`.
- E2E in `apps/api/test/`: 6 tests in one day with `inBaseline` pay 6 × 40 the first time only; a second baseline day pays 3; `inBaseline` without a prior exemption on another day pays 3.

### 3.2 Screens
- New route `app/(app)/assessments/baseline.tsx`:
  - **Intro:** "6 tests · 10 min · no equipment · up to +320 XP", the list with minutes, and Start.
  - **One step per test:** a progress pill "2 of 6", the protocol always open, the result entry (reuse the input pieces of `[type].tsx`, extracted into `components/game/AssessmentInput.tsx` so both screens share them), Skip and Next. Next posts `POST /assessments` with `inBaseline: true, from: 'baseline'`.
  - **Built-in timer** for duration tests (`inputKind === 'duration'`): new `components/game/TestTimer.tsx`. It has the 3·2·1 countdown (reuse the countdown component and haptics from the live session; do not import `LiveSession` itself) and a big Start/Stop that fills the duration field. For `burpees_5min`, a 5:00 countdown that buzzes at the end, then the reps field. Also add the timer to `[type].tsx` for any duration test.
  - **`resting_hr` step:** if Health has a reading from the last 7 days, show it prefilled ("From Apple Health, this morning"). Otherwise "Measure tomorrow morning", which sets a local reminder and leaves the step open.
  - **Summary:** the attribute ring animating "?" → value for each test, the potential reveal when ≥ 3, a rank-up when it happened (the existing `CelebrationHost` events cover `rank_up` and achievements), total XP, and Share (Phase 5).
  - **Resume:** progress in `stores/baseline.ts` (zustand + secure storage like other stores), keyed by account.
- Catalogue header: a pinned "Start here: your 10-minute baseline" card while fewer than 3 core attributes have standardized evidence.
- Fill in the Phase 2 placeholders: every "→ baseline" target now uses `baselineHref`.

### 3.3 R5: first week
- Edition copy (`packages/engine/src/edition/reality.ts`, `introParagraphs` and the pt equivalent): name the baseline alongside logging.
- `(tabs)/index.tsx` `attentionBlock`: a `BaselineCard` (new, `components/game/BaselineCard.tsx`) for account age 0–14 days, fewer than 3 standardized core attributes, not dismissed. Hidden the same day after a logged session, so it never competes with a session recap. Dismissal follows the decision table.
- `log/[type].tsx` success screen: on the athlete's first or second logged session, one line under the recap, "Unlock the rest of your profile: 10-minute baseline", shown once.

**Check Phase 3:** the API e2e above; mobile tests for `stores/baseline` resume logic; web build run-through of the full baseline (fresh athlete) including skip, resume after reload, and the summary; the timer on a phone or simulator (web timers throttle in a hidden pane).

## Phase 4: quests and reminders (R6, R7, about 1.5 days, API deploy)

### 4.1 R6: reliable test quest (`apps/api/src/modules/progression/quest-sync.ts`)
- Take `weekly_assessment` out of the random general pool. Assign it in its own step when the athlete has no standardized test yet (ignore `minLevel` in that case), or when any previously taken test is retest-ready (`retestIn === 0`).
- It replaces one general pick, so the total stays `QUEST_SLOTS.weekly`.
- Its objective target stays 1. For first-timers, the quest's action (`lib/objectives.ts`) opens the baseline; otherwise the due test.
- `objectiveAction` gets the overview passed in (or a small `testTarget` field from the API on the quest) so it can return a specific test.
- E2E in `quest-loop.e2e-spec.ts`: a new athlete at level 1 gets the test weekly; an athlete with a due test gets it; others keep the random mix.

### 4.2 R7: retest reminder (`apps/api/src/modules/reminders/`)
- `pick.ts`:
  - New kind `retest_due` (slot `evening`, last in `EVENING_ORDER`).
  - Facts: `retest?: { typeKey, name, days, xp, reason: 'due' | 'stale' }`, chosen as the most overdue test the athlete has taken before, or the stale attribute's starter test.
  - Words in en and pt, matching the audit copy.
  - At most once per 7 days: the service checks the reminder log for `retest_due` in the last 7 local days.
- `reminders.service.ts`: gather the fact. Use the catalogue query (latest per type and `retestDays`) plus the overview's `reassessments` (`stale_evidence`, `conflicting_evidence`, `returning_discipline`).
- Notification `data.screen` is the test route with `from=push`. `notificationTarget` maps it. The app fires `retest_reminder_opened` when it opens from that push.
- Tests: `pick.spec.ts` (priority, weekly limit) and `reminders.e2e-spec.ts` (a due test sends one reminder, not two in a week; preferences off sends none).

## Phase 5: social and derived confirmation (R8, R9, about 3 days, mobile + small API)

### 5.1 R8: confirm a derived result
- `activities/[id].tsx`: when the athlete's own accepted run produced a derived `run_1k|run_5k|run_10k|run_half_marathon|run_marathon` measurement (the activity detail already lists its evidence; check the payload), show "That run counts as a {distance} in {time}. Was it all-out? Record it as a test." It opens `testHref(type, 'activity_nudge')` with `prefill` and `activityId` params.
- `[type].tsx`: read `prefill`, and show "From your run on {date}" with a checkbox, "It was an all-out effort on a flat course", which is required to record.
- API: no schema change. Send the existing optional `note` ("Confirmed from run on {date}") so staff reviewing a flagged result can see where it came from.
- Same pattern for e1RM from a logged set (`e1rm_*`) and `max_pushups` / `max_pullups` / `plank_hold` from bodyweight sets.
- Catalogue and attribute detail: label derived latest values "From training · provisional" with "Confirm with a test".

### 5.2 R9: share and compare
- `ShareCard.tsx`: an `assessment` style with the test name, value, score, attribute and rank, and an age-graded line when present. It is offered on the result screen and the baseline summary, and tracks `assessment_shared`.
- Feed item `assessment_recorded`: API side in the feed read model (`social` module), gated by the new privacy toggle (Settings → Privacy → "Share test results"), default off. Standardized results only, never flagged ones.
- `[type].tsx`: "{n} friends have taken this test", from a new `GET /assessments/:typeKey/friends` that returns a count and, for friends who share, their score (not the raw value). Opens the attribute leaderboard filtered to friends.
- Challenges: a "test duel" template (both take the same test within 7 days; the higher score wins) on top of the existing challenge creation. Scope it separately if challenge rules need engine changes.

**Check Phase 5:** the API e2e for the friends endpoint's privacy rules (non-friends 404, sharing off means no score); share card rendering on web; the feed item only with the toggle on.

## Rollout and follow-up

| Step | Ships as | Gate |
|---|---|---|
| Phase 0 + 1 | API deploy (engine) + EAS update | none; take the "before" reading a week later |
| Phase 2 | EAS update (+ API deploy for `lastXpAt` / attribute diff) | Phase 1 events visible in PostHog |
| Phase 3 | API deploy first, then EAS update | the XP exemption e2e passes |
| Phase 4 | API deploy | — |
| Phase 5 | API deploy + EAS update | privacy review of the feed item and the friends endpoint |

After each phase:
- Update `docs/STATUS.md` with what was checked and what wasn't.
- After two weeks, compare against the funnel (prompt seen → opened → recorded), the share of new athletes testing in week 1, and the share of weekly active athletes with ≥ 3 standardized core attributes.

## What can run in parallel

- Phase 0 must merge first.
- Phase 4 (API only) can then run alongside Phase 2 (mobile only): they share no files.
- Phase 3 depends on Phase 2's `AssessmentInput` extraction and links.
- Phase 5.1 and 5.2 are independent of each other.

Estimated total: about 10–11 working days.
