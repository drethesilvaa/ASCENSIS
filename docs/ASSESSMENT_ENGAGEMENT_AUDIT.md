# Assessment engagement audit

2026-12-02 · branch `claude/assessments-engagement-audit-48f9e4` · audit only, no app code changed.

**Question:** why do most Ascensis athletes never record an assessment, when assessments feed attributes, power, potential and rank? And what would get them doing it?

**Short answer:** assessments are a side room, not part of the main path. Nothing on Home, in onboarding or in the log flow asks for a test. The closest prompts sit low on the Profile tab, and they open a catalogue of 37 tests rather than a test. The test screen never says what the athlete gets for doing it: XP, a revealed attribute, potential, the rank gate. And because logged runs and lifts already fill in Endurance and Speed (derived evidence), the Profile screen looks "done enough" to most athletes. Running, cycling and lifting athletes never feel a gap. The reward is real: a first session of three tests is worth about 320 XP, more than two hours of running. It is just invisible until afterwards.

Screenshots (Expo web build at 375 × 812, local API, a fresh test athlete with three logged 5.4 km runs) are in [`docs/assessment-audit/`](assessment-audit/). The assessments list renders dimmed in the web capture (an entering animation the hidden preview pane did not finish). That is a capture artefact, not what a phone shows.

---

## 1. Where assessments live and how athletes reach them

### 1.1 Screens

| Screen | File | What it does |
|---|---|---|
| Catalogue | `apps/mobile/src/app/(app)/assessments/index.tsx` | Physical / My disciplines tabs, search, chips **All · Retest ready (n) · Not taken (n)**, tests grouped by core attribute. A fresh athlete sees **"Not taken (37)"**. The same test appears under several attributes: push-ups and pull-ups are listed under both Strength and Endurance. |
| Test form | `apps/mobile/src/app/(app)/assessments/[type].tsx` | Status card ("Standardized test · not taken yet"), result field, "I followed the protocol / An estimate", the protocol (expanded until first taken), **Record result**. The result screen shows the value, the score, "+40 XP" (or the cooldown note) and overall power before → after. |
| Attribute detail | `apps/mobile/src/app/(app)/attributes/[key].tsx` | Lists the tests for that attribute, its evidence and history. Shows the reassessment notice for that attribute, with "request a reassessment". |

### 1.2 Every entry point

| # | Where | Trigger / visibility | Goes to | Taps from app open |
|---|---|---|---|---|
| 1 | **Home** (`(tabs)/index.tsx`) | **None.** The power row shows a "Provisional" / "Not assessed" pill, but tapping it opens `/power`, not a test. | — | — |
| 2 | **Onboarding** (`(setup)/index.tsx`) | **None.** Intro → body basics → disciplines → character. The intro copy says "Log a workout, a run or last night's sleep" (screenshot 01). Tests are not mentioned, even though the landing page promises "Ranks earned from real results". | — | — |
| 3 | **Profile tab → attribute ring** (`components/game/AttributesPanel.tsx`) | Always. Untested attributes show "?" (screenshot 03). | Attribute detail → test list → test | 4 |
| 4 | **Profile → Rank and power → "Assess"** (`(tabs)/character.tsx:105`) | Only while potential is "uncharted" (fewer than 3 core attributes with *any* evidence). Copy: "Do 1 more assessment to see your potential." It sits below the progress chart, calendar, reviews and trophies, about 5 screens down (screenshot 04). | Catalogue | 2 taps + long scroll, then pick a test (3) |
| 5 | **Profile → Your journey → "Assessments"** (`character.tsx:177`) | Always, as the 4th row of 8, at the bottom of the tab. | Catalogue | 3 + scroll |
| 6 | **Sport hub "Your scores"** (`sports/[sport].tsx:45-73`) | "Not tested" next to an attribute (screenshot 07: Recovery). The row is not tappable; the whole card opens `/power`. | `/power` (no test) | — |
| 7 | **Hybrid hub "Open assessments"** (`sports/[sport].tsx:384`) | Only when Strength or Endurance balance is null. | Catalogue | 3+ |
| 8 | **Goals tab quests** (`lib/objectives.ts:68`) | "Measure the climb" (weekly, level ≥ 2), "The Trial of Measures" (monthly, level ≥ 4), "First Measure" (milestone). The weekly one is a *general* weekly: after up to 2 discipline weeklies, `seededPick` fills the remaining slots of 4 (`QUEST_SLOTS.weekly`) from 5 general weeklies (`apps/api/src/modules/progression/quest-sync.ts:111-121`). So an athlete with two sports sees it about two weeks in five, and never before level 2. The "Test" button opens the catalogue. | Catalogue | 3 |
| 9 | **Notifications screen → "Right now"** (`notifications.tsx:33`) | Shows reassessment prompts with `priority ≤ 2` only. **`never_assessed` is priority 3**, so an athlete who has never tested never sees it. Stale / conflicting / returning prompts appear only if the athlete opens the inbox. | Attribute detail | 3–4 |
| 10 | **Power screen** (`power.tsx`) | Rank requirement list shows "Standardized tests on record 0 / 1" with a lock icon. `RequirementList` (`components/game/index.tsx:139`) is not pressable. Uncharted potential copy says "Assess three or more physical attributes" with no button. | — | — |
| 11 | **Leaderboards** (`leaderboards.tsx:191`) | For attribute boards, the empty action is "Record a result". | Catalogue | 3+ |
| 12 | **Classes / Heroes** (`classes.tsx`, `heroes.tsx`, `heroes/[key].tsx`) | "not tested" labels, "Assess attributes", "Fill in the gaps". Deep screens few athletes visit. | Catalogue | 4+ |
| 13 | **Tutorial** (`components/game/Tutorial.tsx:135`) | One card: "Character → Assessments". Says a test "counts for more than a normal log", but not what you get. | — | — |
| 14 | **Push / reminders** (`apps/api/src/modules/reminders/pick.ts`) | **None.** The reminder kinds are coach_workout, monthly_report, weekly_recap, claim_expiring, almost_there, puzzle_streak, claim_waiting. There is no "retest due", "attribute going stale" or "unlock your score". `reassessmentPrompts` is computed for every overview but never pushed. | — | — |

**Conclusion:** zero entry points on the screens athletes open every day (Home, Log, live session end, activity detail). Every working entry point lands on the 37-row catalogue, which then asks the athlete to choose. There is no recommended "do this one".

### 1.3 Friction on the test itself

- **Choice overload.** 37 untaken physical tests, duplicated across groups, with no "start here", no time estimate and no equipment label. A no-equipment, 10-minute battery exists in the catalogue but is never presented as one (see §3 R2).
- **Equipment and space.** Of the core tests: Speed and Agility need a measured 20 m or a cone layout (`sprint_20m`, `t_test`, `shuttle_5_10_5`). Pull-ups and dead hang need a bar. Vertical jump needs a wall and a partner. Cooper and 400 m want a track. FTP needs a power meter. The ones you can do at home with nothing: `max_pushups`, `plank_hold`, `deep_squat_hold`, `sit_and_reach`, `back_scratch`, `broad_jump` (a tape measure), `single_leg_balance`, `burpees_5min`, `resting_hr`.
- **No timer.** Plank, dead hang, squat hold, balance, burpees (5 min) and Cooper (12 min) are timed tests, but the screen has only a result field. The athlete needs a second app to run the clock, then has to come back and type the number. The live-session clock and countdown already exist (`components/live/LiveSession.tsx`, `COUNTDOWN_ACTIVITY_TYPES`).
- **Honesty friction.** "I followed the protocol / An estimate" and "Be honest: the ledger is only useful if it is true" are good for data quality. But on a first visit they read as a warning, and the 70 cap on estimates is explained only after the athlete picks it.
- **Bodyweight gate.** Load tests block on missing bodyweight. Onboarding collects it, so this mostly hits athletes who skipped it.
- **Unclear value.** "Standardized test · not taken yet" is the only status. The form never shows XP, which attribute it fills, potential, or the rank gate. The result screen shows overall power before → after, but not the attribute that just went from "?" to a number.
- **Copy and i18n** on this path. *Corrected 2026-12-02:* an earlier version of this audit said "Ask for a review", "Overall power … → …", "Retest no sooner than every {n} days", "Not tested", "Open assessments" and the Profile journey rows were untranslated. They are not: `<T>`, `Button` and the other UI primitives translate exact English text through the shared dictionary `packages/engine/src/i18n/pt.ts`, and all of these are in it. The one real defect was `potentialHint`: its pt template appended "s" to "avaliação", giving "avaliaçãos".

---

## 2. The reward loop

### 2.1 What an assessment actually gives

| Reward | Rule | Source |
|---|---|---|
| XP | **40 XP** per test type, once per 28 days, at most 3 per day; nothing for a flagged result | `packages/engine/src/config/xp.ts` (`XP_RULES.assessment`), `assessments.controller.ts:148` |
| Milestone quest "First Measure" | +80 XP and the `first_measure` trophy | `content/quests.ts:173` |
| Trophy "Shown, Not Claimed" | +120 XP at 3 standardized tests; "The Full Ledger" +300 XP at 8 | `content/achievements.ts:107-108` |
| Weekly / monthly quests | +100 XP for 1 test in a week (when offered), +350 XP for 3 in a month (level ≥ 4) | `content/quests.ts:130,158` |
| Attribute unlock | A "?" attribute gets a value. A standardized test has source weight **0.75** vs **0.55** for a logged workout and **0.35** for self-report. A repeat moves it toward "Established" (≥ 0.8). | `config/confidence.ts` |
| Power | An untested attribute sits at the prior (10). A tested one counts at its confidence-adjusted value, and Physical power punishes weak attributes, so filling a gap raises power more than improving a strong one. | `config/confidence.ts` (`PRIOR_SCORE`), `power/` |
| Potential | Shown only with ≥ 3 core attributes assessed (`POTENTIAL_CONFIG.minAssessedForBand`) | `potential/estimate.ts:20` |
| **Rank gate** | Reality ranks: **Intermediate** needs 1 standardized test, **Proficient** 3, **Advanced** 5, **Expert** 7, then 9, 11, 13. Derived evidence never counts: only `standardized_test` or `verified_competition` sources do. | `config/ranks.ts`, `ranks/eligibility.ts:27` |

**A first session of three no-equipment tests is worth about 120 (3 × 40) + 80 (First Measure) + 120 (Shown, Not Claimed) = 320 XP**, plus 100 or 350 more when a test quest is active. It also unlocks up to three "?" attributes, potential, and the Intermediate rank gate. For comparison: a 30-minute run earns about 50 XP (screenshot 02: +50 XP per 5.4 km run), and the daily activity cap is 300.

### 2.2 Why it doesn't feel that way

1. **None of it is visible before the test.** The test form shows no XP, no "fills Strength", and no "1 of 1 test needed for Intermediate". The "+40 XP" appears only on the result screen.
2. **Derived evidence hides the gap for exactly the users who train most.** Three logged runs already gave the test athlete Endurance 40, Speed 40 and a "5 km run · 40" line in the catalogue. Their Profile reads "2 of 8 physical attributes assessed" (it counts derived evidence). The derived path covers running standards via Riegel (`activities/derive.ts`), swim 100/400, cycling FTP, e1RM for lifts with bodyweight, bodyweight-exercise max reps and holds, and resting HR / HRV from Health (`health.controller.ts`). It does **not** cover Agility, Coordination, Mobility, Explosiveness (except Olympic lifts) or sprint Speed. So the attributes a typical athlete leaves as "?" are the ones that need a dedicated test, but nothing says so.
3. **The rank gate is silent.** A runner can reach Novice and Active (2 core attributes ≥ 25) on runs alone. They then stall below Intermediate with "Standardized tests on record 0 / 1" buried on `/power`, never on Home, as a non-tappable lock. Home just shows "Next: Active · 67%" / a progress bar that stops moving.
4. **The power result is abstract.** "Overall power 1,718 → 1,802" means little. What would land is "Mobility: ? → 46" and "You're now Intermediate".
5. **Unassessed attributes don't look like a loss.** The prior of 10 is deliberately neutral ("neither rewarded nor treated as zero"). That is fair, but it means "?" looks like "not applicable" rather than "points waiting".

---

## 3. Recommendations

Ranked by impact ÷ effort. "Effort" assumes the current architecture: mobile-only changes ship as an EAS update to binaries on the current fingerprint; API changes need a deploy.

| # | Recommendation | Impact | Effort | Where |
|---|---|---|---|---|
| **R1** | **"Unlock your score" on every "?" and "Not tested"**, deep-linking to *one* suggested test | High | S | AttributesPanel, sport hubs, power, Home |
| **R2** | **Starter battery: "10-minute baseline", no equipment**, as one guided flow with a built-in timer | High | M | new `/assessments/baseline`, catalogue header |
| **R3** | **Show the reward before the test** (XP, attribute, rank gate, potential) and the attribute change after it | High | S | `assessments/[type].tsx` |
| **R4** | **Make the rank gate the hook**: Home "next rank" row says "1 test away from Intermediate" and taps into a test | High | S | `(tabs)/index.tsx`, `power.tsx`, `RequirementList` |
| **R5** | **Offer the baseline at the end of onboarding / first week**, with Skip | High | S–M | `(setup)/index.tsx` or a Home card, intro copy |
| R6 | Assessment quest guaranteed in week 1–2 and whenever a test is due | Med | S | `quest-sync.ts` |
| R7 | Retest reminders (push) for due / stale attributes | Med | S–M | `reminders/pick.ts`, notifications |
| R8 | Surface derived "provisional" results as "confirm with a test" | Med | M | attribute detail, activity detail, sport hubs |
| R9 | Share card and friend comparison for test results | Med | M | `ShareCard.tsx`, feed, leaderboards |
| R10 | Fix the never-assessed prompt and catalogue clutter | Low–Med | S | `notifications.tsx`, catalogue |
| R11 | Fix the plural in `potentialHint` (pt "avaliaçãos"); new copy goes through `t()` | Low | XS | §1.3 (corrected) |

### R1 — "Unlock your score" on every untested attribute *(high impact, small)*

Turn every "?" / "Not tested" into a call to action that opens the **single best test for that attribute**. Use the first standardized, no-equipment suggestion from `reassessmentPrompts(...).suggestedAssessments` (already computed and sorted standardized-first in `reassessment/triggers.ts`), or a small `STARTER_TEST` map per attribute.

- `components/game/AttributesPanel.tsx`: a "?" ring gets a small lock + "Unlock" label and opens `/assessments/<test>` directly (1 tap instead of 4).
- `sports/[sport].tsx` `Scores`: make each "Not tested" row its own pressable → test, with the label "Unlock". Keep the card's own tap on `/power`.
- `power.tsx`: the "uncharted" potential block gets a button.

Copy:

| | EN | pt-PT |
|---|---|---|
| Row label | Unlock | Desbloquear |
| Row hint | 2-min test · no equipment | Teste de 2 min · sem material |
| Attribute "?" a11y | Mobility not measured yet. Take a 2-minute test to unlock it. | Mobilidade ainda não medida. Faz um teste de 2 minutos para a desbloquear. |

### R2 — "10-minute baseline": one guided flow, no equipment *(high, medium)*

A fixed battery that measures **6 of the 8 core attributes** with nothing but a phone and a tape measure:

| Attribute | Test (existing key) | Time |
|---|---|---|
| Strength + Endurance | `max_pushups` | ~1 min |
| Strength (isometric) | `plank_hold` | ~2 min |
| Mobility | `deep_squat_hold` (or `sit_and_reach`) | ~1 min |
| Explosiveness | `broad_jump` (best of 3) | ~2 min |
| Coordination | `single_leg_balance` (eyes closed, both legs) | ~2 min |
| Recovery | `resting_hr`, prefilled from Health when connected, else "measure tomorrow morning" | 0–1 min |

Adaptive athletes get the seated set already flagged in `ADAPTIVE_ASSESSMENTS` (`seated_med_ball_throw`, `seated_balance_reach`, `wheelchair_sprint_20m`, `push_6min`).

Flow: an intro card ("6 tests · 10 min · no equipment · +320 XP") → one test per screen with the protocol, **a built-in timer for the timed tests** (reuse the live-session clock and the 3·2·1 countdown), a result field and Next → a summary that reveals the attribute ring filling in, the potential, and the rank change. Each result posts to `POST /assessments` as today, so no API change is needed. A `batch` endpoint would be nice but is not required; the 3-per-day XP cap means tests 4–6 pay no XP on day one, and the summary should say so honestly, or the cap could exempt a first baseline (an engine rule change, `XP_RULES.assessment.maxPerDay`).

Pin it as the first card on the catalogue ("Start here") and use it as the target of R4/R5.

| | EN | pt-PT |
|---|---|---|
| Title | Your 10-minute baseline | A tua avaliação base de 10 minutos |
| Subtitle | 6 quick tests, no equipment. See where you really stand. | 6 testes rápidos, sem material. Descobre onde estás de verdade. |
| Button | Start baseline | Começar avaliação |
| Done | Baseline complete. 6 attributes unlocked. | Avaliação concluída. 6 atributos desbloqueados. |

### R3 — Show the reward before and the change after *(high, small)*

On `assessments/[type].tsx`, under the status card, a "What you get" row built from data already on the client:

- "+40 XP" (or "XP again in {n} days" when on cooldown: `assessmentXpDue`);
- "Unlocks **Mobility**" (or "Updates Mobility · last 52") from `def.indicators` → attribute;
- "Counts toward **Intermediate** (0 / 1 tests)" from `overview.rank.next.requirements`;
- "1 more to reveal your potential" from `POTENTIAL_CONFIG`.

On the result screen, lead with the attribute change ("Mobility ? → 46"), and show the rank change if one happened. The response already carries `progress.events` / `progress.rank`. Put overall power second.

| | EN | pt-PT |
|---|---|---|
| Header | What you get | O que ganhas |
| XP | +40 XP | +40 XP |
| Unlock | Unlocks {attribute} | Desbloqueia {attribute} |
| Rank | Counts toward {rank}: {n} of {m} tests | Conta para {rank}: {n} de {m} testes |
| Result headline | {attribute}: {before} → {after} | {attribute}: {before} → {after} |

### R4 — The rank gate as the hook *(high, small)*

When the next rank's first unmet requirement is `standardized_assessments`, make it the Home rank row's detail line, and the tap target a test (the baseline, R2), instead of "Next: Intermediate · 67%". Make `RequirementList` rows pressable for `standardized_assessments` and `core_attributes` (→ catalogue filtered to "Not taken" / the weakest attribute). The power screen already says "XP only ever satisfies the level requirement. The rest has to be shown." Put the "show it" button right there.

| | EN | pt-PT |
|---|---|---|
| Home rank row | 1 test away from Intermediate | A 1 teste de chegares a Intermédio |
| Button | Take a test | Fazer um teste |
| Power, under requirements | Training alone gets you to Active. From Intermediate up, ranks are earned with tests. | Só com treino chegas a Ativo. A partir de Intermédio, os ranks ganham-se com testes. |

(Check the pt-PT rank names against `aRealityPt` before shipping.)

### R5 — Put the baseline in the first week *(high, small–medium)*

Do not add a mandatory step to onboarding: it already has four screens before the first log. Instead:

1. Change the Day One intro (`edition` copy for `introParagraphs`) to name tests alongside logging.
2. After onboarding, on Home day 0–7 (and not after a session the same day), show a dismissible **"Find your baseline"** card in `attentionBlock` → R2. Hide it once ≥ 3 core attributes have standardized evidence.
3. At the end of the first logged session (the post-log celebration), offer "Unlock the rest of your profile" once.

| | EN | pt-PT |
|---|---|---|
| Intro line | Log a workout or take a 10-minute baseline test, and your profile starts to move. | Regista um treino ou faz a avaliação base de 10 minutos, e o teu perfil começa a mexer. |
| Home card title | Find your baseline | Descobre o teu ponto de partida |
| Home card body | 10 minutes, no equipment. Unlock 6 attributes and your potential. | 10 minutos, sem material. Desbloqueia 6 atributos e o teu potencial. |
| Dismiss | Not now | Agora não |

### R6 — Make the test quest reliable *(medium, small)*

In `quest-sync.ts`, take `weekly_assessment` out of the general random pool when (a) the athlete has no standardized test yet (any level, drop `minLevel: 2` for this case), or (b) any test is retest-ready. Give it its own slot, as `rekindle` has. Consider "Measure the climb" pointing at the baseline for first-timers. The quest's "Test" action (`lib/objectives.ts:68`) should deep-link to the suggested test, not the catalogue.

### R7 — Retest reminders *(medium, small–medium)*

Add a `retest_due` evening reminder kind in `reminders/pick.ts`, low in `EVENING_ORDER`, at most once a week, gated by the existing notification preferences. Source: `reassessmentPrompts` with `stale_evidence`, `conflicting_evidence` or `returning_discipline`, or a test whose `retestIn(...) === 0` that the athlete has done before. It fits the module's stated rule ("every reminder points at something the athlete can gain today"): +40 XP waiting.

| | EN | pt-PT |
|---|---|---|
| Title | Push-ups test ready | Teste de flexões disponível |
| Body | It's been 3 weeks. Retest to see if you've moved and earn +40 XP. | Já passaram 3 semanas. Repete o teste para veres se evoluíste e ganha +40 XP. |
| Stale | Your Mobility result is 4 months old. A 2-minute retest keeps it current. | O teu resultado de Mobilidade tem 4 meses. Um teste de 2 minutos mantém-no atualizado. |

### R8 — Derived results as "confirm with a test" *(medium, medium)*

The engine already turns runs into 1k / 5k / 10k equivalents, sets into e1RM and bodyweight sets into max reps (`activities/derive.ts`). These count as `workout_record` (0.55), never as standardized, so they never satisfy rank gates. Use them as a bridge:

- On the activity detail, when a run covered 5 km: "That's a 5 km time of 27:39. Make it official: run a timed 5 km test." This links to `run_5k`, prefilled, with source `standardized_test` if the athlete confirms it was an all-out effort on a flat course.
- On the attribute detail and the catalogue row, label derived values "From training · provisional" with a "Confirm with a test" action.

Keep the honesty rule: a confirmed time is still the athlete's claim, so it keeps the standardized weight (0.75), not verified.

| | EN | pt-PT |
|---|---|---|
| Activity nudge | That run counts as a 5 km in 27:39. Was it all-out? Record it as a test. | Esta corrida conta como 5 km em 27:39. Foi no máximo? Regista-a como teste. |
| Catalogue tag | From training · provisional | Do treino · provisório |

### R9 — Social: share cards and comparison *(medium, medium)*

- A result share card (the `ShareCard` styles already exist): test, value, score, attribute and rank, with the age-graded line when present. Track it with `track('assessment_shared')`.
- Feed: an "Audit tested Mobility: 46" item, opt-in under the existing privacy controls.
- Leaderboards already have attribute boards, with "Record a result" as the empty action. Add a "friends who've tested this" line on the test screen ("3 friends have taken this test") to create a reason to compare.
- Challenges: a "push-up test duel" template between friends, using the existing challenges/rivalries.

### R10 — Small fixes *(low–medium, small)*

- `notifications.tsx:33`: also show `never_assessed` (priority 3) when the athlete has fewer than 3 tested core attributes, or move a "Right now" card onto Home.
- Catalogue: show each test once (under its primary attribute) with secondary attribute chips; add a "No equipment" filter chip and a time estimate per test; collapse attributes the athlete already has fresh results for.
- `[type].tsx`: explain the self-report cap before the choice ("An estimate counts up to 70"), not after it.

### R11 — Strings *(low; corrected 2026-12-02)*

The strings first listed here are already translated through `packages/engine/src/i18n/pt.ts`, which `<T>` and `Button` look up by exact English text. What remains: `lib/profileWords.ts` `potentialHint` built a pt plural by appending "s" ("avaliaçãos"); replace it with separate one/many keys. New copy for R1, R3 and R4 goes into `locales/track-a.ts` through `t()`. Remember that Ascensis is feminine in pt-PT ("na Ascensis").

---

## 4. Measurement

### 4.1 What exists today

- **PostHog** (`apps/mobile/src/services/monitoring.ts`): opt-in, release builds only, never on web or in dev. It sends:
  - screen views with templated paths (`trackScreen`), so `/assessments`, `/assessments/[type]` and `/attributes/[key]` are already counted;
  - `assessment_recorded` with `typeKey` and `source`, from `WRITES` on a successful `POST /assessments`;
  - `rank_up`, `achievement_unlocked` (including `first_measure`, `three_measures`) and `quest_claimed`.
- **Database:** `Assessment` rows (with `source`, `status`, `activityId` / `milestoneId` for derived ones), `XpEntry` with `sourceType = 'assessment'`, `UserQuest` for the test quests. This is the source of truth for adoption and works without consent, since it is our own data.
- **Missing:** where the athlete came from, what prompt they saw, and drop-off between opening a test and recording it.

Because PostHog is opt-in, funnel numbers will cover only consenting athletes. Use them for **rates** (conversion between steps), and the database for **totals** (how many athletes have ever tested).

### 4.2 Events to add

All enum-only properties, matching the privacy rules at the top of `monitoring.ts`. No values or results.

| Event | When | Properties |
|---|---|---|
| `assessment_prompt_seen` | A prompt renders (once per screen per session) | `surface`: home_card · home_rank · profile_ring · profile_potential · sport_hub · power · quest · notification · onboarding · activity_nudge · push; `attribute` |
| `assessment_prompt_tapped` | The prompt is tapped | `surface`, `attribute`, `target`: test · catalogue · baseline |
| `assessment_opened` | `[type].tsx` mounts | `typeKey`, `from` (route param set by the link: same values as `surface`), `firstTime` (bool) |
| `assessment_timer_started` | Built-in timer (R2) starts | `typeKey` |
| `assessment_recorded` | *exists* | add `from`, `firstTime`, `inBaseline` |
| `assessment_abandoned` | `[type].tsx` unmounts without a record after opening | `typeKey`, `from`, `hadValue` (bool) |
| `baseline_started` / `baseline_step` / `baseline_completed` | R2 flow | `step`, `count`, `skipped` |
| `assessment_shared` | R9 | `typeKey`, `format` |
| `retest_reminder_opened` | Push tap (R7) | `reason` |

Pass `from` as a route param on every link into `/assessments/...` so the test screen knows where the athlete came from.

### 4.3 Funnel and metrics

**Funnel:** prompt seen → prompt tapped → test opened → (timer started) → recorded → second test within 7 days → retest within 60 days.

**North-star:** share of weekly active athletes with **≥ 3 core attributes backed by a standardized test** (that unlocks potential and gets them past the first rank gate).

**Supporting metrics:**

- % of new athletes who record a test in the first 7 days (the cohort target for R2/R5);
- median tests per tester; baseline completion rate;
- % of athletes stuck on Active with the `standardized_assessments` requirement unmet;
- retest rate after a `retest_due` reminder vs no reminder;
- self-reported vs standardized share (R3/R10 should not push it toward estimates).

**Baseline query** (run on production by André, read-only; not run in this audit):

```sql
-- Share of onboarded athletes with at least 1 / 3 standardized tests on record
WITH t AS (
  SELECT "userId", COUNT(DISTINCT "typeKey") AS types
  FROM "Assessment"
  WHERE "deletedAt" IS NULL AND "activityId" IS NULL AND "milestoneId" IS NULL
    AND source IN ('standardized_test', 'verified_competition') AND status <> 'rejected'
  GROUP BY "userId"
)
SELECT COUNT(*) AS athletes,
       COUNT(t."userId") FILTER (WHERE t.types >= 1) AS tested_1,
       COUNT(t."userId") FILTER (WHERE t.types >= 3) AS tested_3
FROM "Character" c LEFT JOIN t ON t."userId" = c."userId";
```

(Column names follow the Prisma models seen in the API code. Check them against `schema.prisma` before running.)

---

## 5. Suggested order

1. **Week 1 (EAS update, mobile only):** R3 (reward before/after), R1 (Unlock links), R4 (Home rank hook), R11, plus the `from` param and the new events (§4.2), so the change is measurable.
2. **Week 2–3:** R2 baseline flow with a timer, R5 Home card and intro copy.
3. **Then, with an API deploy:** R6 quest slot, R7 retest reminder, R10 never-assessed prompt.
4. **Later:** R8 derived → confirm, R9 social.

## Appendix: method

- Code read on this branch (`2559100`): `apps/mobile/src/app/(app)/assessments/*`, `(tabs)/index.tsx`, `(tabs)/character.tsx`, `sports/[sport].tsx`, `power.tsx`, `notifications.tsx`, `attributes/[key].tsx`, `(setup)/index.tsx`, `lib/objectives.ts`, `components/game/Tutorial.tsx`, `services/monitoring.ts`; engine `config/{assessments,xp,confidence,ranks}.ts`, `activities/derive.ts`, `reassessment/triggers.ts`, `ranks/eligibility.ts`, `potential/estimate.ts`, `content/{quests,achievements}.ts`, `edition/reality.ts`; API `assessments.controller.ts`, `progression/quest-sync.ts`, `progression/progression.service.ts`, `reminders/pick.ts`, `integrations/health.controller.ts`.
- Screens checked in the Expo web build (port 8111, local API on 3333) with a local test account (`asm-audit@example.test`, local database only) that has three logged runs: Day One intro, Home, Profile, the assessments catalogue, the push-up test, the running hub.
- No production data was read. The "most users don't test" premise comes from the brief; §4.3 has the query to confirm it.
