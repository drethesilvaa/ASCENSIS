# The progression system

This document specifies every rule that turns real activity into a character. It mirrors the code in `packages/engine`; each section names the file that implements it. Numbers quoted here are the values in the configuration files at engine version **1.0.0** (power formula `power-v1`, XP rules `xp-v1`).

Two statements frame everything else:

1. **Scores are game scores.** The 0–100 values come from benchmark tables chosen so that a beginner, a trained amateur and an elite performer land in recognisably different places. They are not clinical norms and make no claim of scientific validity.
2. **Overall Power is not a universal measure of athletic ability.** It is an in-game composite. It never ranks one sport above another, and the app says so wherever the number is shown.

## 1. Five independent concepts

| Concept | What it is | Fed by | Never fed by |
| --- | --- | --- | --- |
| **Attributes** | Estimated capability, 0–100, each with current / peak / mastery | Scored evidence | XP, volume |
| **Power** | Composite ratings (Physical, per-discipline, Overall) | Attributes and their confidence | XP, volume |
| **Rank** | A seal of standing, ten tiers | Peak-based power **and** explicit requirements | XP alone |
| **Potential** | Estimated room for improvement | Trends and history | — (it feeds nothing) |
| **XP / Level** | Participation in the game | Activities, quests, tests, milestones | — (it feeds no attribute or power) |

## 2. Attributes — `config/attributes.ts`, `config/disciplines.ts`

Three layers. The calculation code iterates over definitions; no attribute name is hard-coded, so adding or re-weighting one is a configuration change.

### 2.1 Core physical (8)

Each attribute is a weighted set of **indicators**. The underlying indicators stay visible in the app.

| Attribute | Indicators (weight) |
| --- | --- |
| Strength | Maximal strength 0.45 · Bodyweight strength 0.30 · Isometric strength 0.25 |
| Endurance | Aerobic 0.40 · Anaerobic 0.20 · Muscular 0.20 · Sport-specific 0.20 |
| Speed | Acceleration 0.25 · Maximum sprint 0.25 · Sustained pace 0.30 · Repeated sprint 0.20 |
| Agility | Change of direction 1.0 |
| Mobility | Posterior chain 0.35 · Hips & ankles 0.35 · Shoulders 0.30 |
| Explosiveness | Jump power 0.60 · Loaded / sprint power 0.40 |
| Coordination | Balance 0.50 · Rhythm & timing 0.50 |
| Recovery | Resting heart rate 0.35 · HRV 0.30 · Heart-rate recovery 0.35 |

Speed and Endurance are decomposed precisely so that a 100 m sprint and a half marathon are never treated as the same measurement: they feed different indicators (`core.speed.max_sprint` vs `core.endurance.aerobic`).

### 2.2 Specialization (10 disciplines)

Running, Strength Training, Brazilian Jiu-Jitsu, Cycling, Swimming, Football, Basketball, Racket Sports, Striking Arts, Hybrid Fitness. Each declares its own attributes — for example Running: Aerobic Performance, Running Economy, Sprint Performance, Pace Consistency, Distance Performance; BJJ: Grappling, Technical Mastery, Takedown Ability, Positional Control, Submission Ability, Fight IQ; Strength: Maximum Strength, Relative Strength, Strength Endurance, Technical Lifting.

A discipline is rated only when the athlete practises it (declared, or auto-enrolled by logging an activity of that discipline). The athlete can remove either kind: history stays, the rating goes, and only a session of that discipline recorded after the removal (or a new test or grade) enrols it again. Shared tests — a 5 km informs both Running and Hybrid Fitness — never conjure a rating for a discipline the athlete has not taken up.

### 2.3 Lifestyle (4) — `lifestyle/compute.ts`

Discipline, Sleep Consistency, Recovery Habits, Nutrition Consistency. These measure consistency of habits over the last four to eight weeks and are never presented as athletic performance.

| Attribute | Rule |
| --- | --- |
| Discipline | Per 7-day window: `min(1, activeDays / 3)`. Training a fourth or seventh day adds nothing; three sessions and four rest days is a perfect week. Only windows since the first logged session count. |
| Sleep Consistency | Half duration score (1.0 inside 7–9 h, falling to 0 at 4 h and at 12 h), half bedtime regularity (circular SD of bedtimes: 30 min = full, 120 min = none). |
| Recovery Habits | Per week: half for taking a rest day and never exceeding six consecutive training days, half for deliberate recovery sessions (saturates at two). Protected days (below) count as rest days and break a run of training days. |
| Nutrition Consistency | Per week: 60% logging meals on five days, 40% reaching the water target on five days. The target is the athlete's own (Training preferences, 500–6000 ml), else 30 ml/kg, else 2 L. A new target applies from today: earlier days keep their XP, but quest progress is recomputed against the current target, so a mid-week change can move the weekly water quest by a day. **Calories are never scored.** |

#### Protected days — `lifestyle/protected.ts` (engine 1.9.0)

`ProgressionInput.protectedDates` is a map of calendar days to a source (today only `'cycle'`: logged period days and logged symptom days, from opt-in cycle tracking, looked back 70 days). The rules are generic and never name the source:

- Recovery Habits treats a protected day as a rest day even if a session was logged on it, so a hard week around a period never costs the rest-day half or lengthens the training run. Protection only prevents a loss: it never adds recovery sessions.
- Quests with an `active_days` objective and a window of at least 7 days (`PROTECTED_MIN_WINDOW_DAYS`) lower their target in proportion to the protected days without training in the window: `max(1, min(target, ceil(target × (days − protected) / days)))`. A 4-of-7 weekly quest with 3 protected rest days needs 3.
- Discipline is unchanged (three active days a week is already the ceiling, so rest days are never punished).
- Retroactive: logging a period day later recalculates the athlete (`rest_days_updated`). Protected days look like ordinary rest days everywhere a friend can see.

The cycle rules themselves (periods, next-period estimate, check-in, insight, cycle-gap note) live in `cycle/cycle.ts` (`CYCLE_RULES`): spotting alone is neither a period day nor a symptom day; bleeding days at most 2 days apart are one period; the estimate uses the last 6 cycle lengths between 21 and 45 days (2–3 preliminary, 4–6 established; spread over 9 days is "irregular" with a shortest-to-longest window, otherwise ±3 days); no estimate unless the athlete's context is `none` (hormonal contraception, pregnancy, perimenopause or other).

## 3. Evidence — `config/assessments.ts`, `assessments/score.ts`

Every attribute value rests on **evidence**: a scored measurement with a type, raw value, unit, date, source, discipline, validation status and the engine version that scored it.

### 3.1 Scoring

Each of the ~65 assessment types has a piecewise-linear benchmark table mapping the raw value to 0–100. Values outside the table are clamped to its ends (no extrapolation). Additional rules:

- **Reference group.** Tables are defined for the male reference group; a per-type factor adjusts the anchors for female athletes so that equivalent relative performances earn equivalent scores. Athletes who do not state their sex are scored against the midpoint. Age grading is not implemented (see STATUS).
- **Bodyweight normalisation.** Load-based lifts are scored on load ÷ bodyweight. Without a bodyweight on file a lift is recorded but **not scored** — the engine refuses to guess. Adding a bodyweight later scores the last 120 days of lifts.
- **Bounds.** A value outside the plausible range is rejected.
- **World-class results** (beyond a per-type threshold) are accepted but **flagged** for review.
- **Self-report cap.** A self-reported result cannot score above a per-type ceiling (65–80).

### 3.2 Sources and trust — `config/confidence.ts`

| Source | Weight | Meaning |
| --- | --- | --- |
| `verified_competition` | 1.00 | Confirmed by a third party |
| `standardized_test` | 0.75 | In-app protocol, self-administered |
| `wearable_import` | 0.65 | Device-measured; imported data is never a verified result |
| `workout_record` | 0.55 | Structured log (sets × reps × load) |
| `manual_activity` | 0.50 | Typed-in distance / time |
| `self_reported` | 0.35 | Estimates and ratings, always capped |

Flagged evidence counts at half weight, and only when no validated evidence exists for the indicator.

### 3.3 Evidence derived from activities — `activities/derive.ts`

A logged activity yields evidence automatically:

- **Lifts**: best working set → estimated 1RM (Epley, 1–10 reps only; warm-ups ignored), scored relative to bodyweight for core Strength and in absolute load for the Strength Training discipline.
- **Bodyweight and holds**: best unweighted set (push-ups, pull-ups), longest hold (plank, dead hang).
- **Runs**: converted *down* to the largest standard distance actually covered (1 / 5 / 10 / 21.1 / 42.2 km) with Riegel's exponent 1.06. A longer distance is never invented. Also longest run, pace consistency (CV of ≥ 3 km splits) and aerobic efficiency (m/min ÷ heart rate on runs ≥ 20 min).
- **Rides and swims**: longest effort; FTP per kg from a 20–70 minute power average; 100 m / 400 m swim times.

- **Set options and cardio sets: distance/calorie (`cardio`) sets count for no strength record or muscle volume; a `missed` set counts for no record, volume or muscle set; carries and sleds give no one-rep max; kipping and butterfly reps are rep records but not the strict max-reps assessment. A for-time benchmark record needs the WOD's `timeSec`; the session duration is never used. A `timeSec` more than 60 s over the session is rejected, and a benchmark score beyond `WOD_PLAUSIBLE` (engine 1.10.1; twice the room when scaled) is held for review. Benchmark WODs** (`activities/wod.ts`, engine 1.9.5): a `wod` or `crossfit` session named exactly after a benchmark, with Rx+, Rx or Scaled chosen, is a record candidate kept per name, division and format: fastest time (not when capped), most rounds + reps, most reps, or heaviest load. Records only, no evidence. **WOD movements as sets** (`activities/wod-sets.ts`, 1.11.0): `metrics.wod.blocks` are stored as sets marked `fromWod` (once for time, once per round for AMRAP, EMOM, Tabata and intervals; none when capped, max load or rounds missing; an exercise already logged by hand is skipped). They count for volume, muscles and tonnage, never for a max, a record or evidence.

Derived evidence inherits the doubt of its activity: evidence from a flagged activity is flagged.

### 3.4 What is deliberately kept apart

- A BJJ belt is recorded as a **milestone** and informs Technical Mastery only. It never becomes strength or any physical attribute. (Unit-tested.) See §11 for the belt journey.
- Apple Health reports HRV as SDNN; Ascensis scores RMSSD. They are different measurements, so HRV is imported from Health Connect only.
- Absolute lift load feeds the Strength Training discipline, not the core Strength attribute.

## 4. From evidence to an attribute — `attributes/compute.ts`

### 4.1 Current value of an indicator

1. Only evidence inside the **current window (120 days)** defines the current value.
2. Per assessment type, the representative result is the **best one from the last 42 days**, or the most recent when nothing is that recent. (A slow recovery jog does not lower what a hard run showed.)
3. Representatives of different types are averaged, weighted by source weight × the type's trust for that indicator.
4. **Carry-forward.** With nothing inside the window the last known value is kept unchanged and the indicator is marked stale. Missing data lowers *confidence*, never the score.

### 4.2 Confidence and freshness

Confidence (0–1) is separate from the score. Independent pieces of evidence corroborate:

```
confidence = 1 − Π (1 − weightᵢ × trustᵢ × freshnessᵢ × corroborationᵢ)
```

- Freshness factor: fresh (≤ 45 d) 1.0 · aging (≤ 120 d) 0.7 · stale (≤ 365 d) 0.35 · expired 0.15.
- Corroboration: up to three results per type count, at 1, 0.5 and 0.25.
- Levels: **provisional** < 0.5 ≤ **developing** < 0.8 ≤ **established**.

So one standardized test is *developing* (0.75); repeating it makes it *established* (0.84); a single self-report is *provisional* (0.35).

### 4.3 The attribute

```
value      = weighted mean of indicators that have evidence
coverage   = share of indicator weight that has evidence
confidence = mean indicator confidence × (0.6 + 0.4 × coverage)
effective  = 10 + (value − 10) × confidence        ← used inside power
```

The prior of **10** is where an unassessed attribute sits: neither rewarded nor treated as zero. An attribute "needs reassessment" when it has never been assessed or its newest evidence is stale.

### 4.4 Three independent values

| Value | Definition | Behaviour |
| --- | --- | --- |
| **Current** | §4.1 | Moves only when new evidence arrives. Can go down. |
| **Peak** | Best *validated* result per type over all time, combined the same way | Never lowered by time or a change of sport. Derived from the evidence set, so removing or rejecting evidence removes its effect. Flagged evidence never counts. |
| **Historical mastery** | Credited practice hours (`attributes/mastery.ts`) | Only grows. Capped at 150 min per activity and 210 min per discipline per day. Feeds no power rating. Tiers: Novice 1 h · Initiate 20 h · Adept 100 h · Veteran 400 h · Master 1000 h · Grandmaster 2500 h. |

Lifestyle peaks are kept by the store as a running maximum.

## 5. Power — `config/power.ts`, `power/compute.ts`

```
PhysicalIndex = powerMean(effective(core attributes), p = 0.5)
SpecIndex(d)  = powerMean(effective(attributes of discipline d), p = 0.75)
SpecComposite = SpecIndex(best) + 0.25 × (SpecIndex(2nd) − 10)⁺ + 0.10 × (SpecIndex(3rd) − 10)⁺
LifestyleIdx  = weighted mean of lifestyle attributes, each blended toward 25 by its confidence
OverallIndex  = 0.45 × PhysicalIndex + 0.40 × SpecComposite + 0.15 × LifestyleIdx

Physical Power        = round(PhysicalIndex × 10)      0–1000
Specialization Power  = round(SpecIndex(d) × 10)       0–1000, one per discipline
Overall Power         = round(OverallIndex × 100)      0–10 000
```

| Choice | Reason |
| --- | --- |
| Power mean with p = 0.5 | Sits below the plain average whenever attributes are uneven. Attributes of 100,100,100,100,0,0,0,0 give 25, not 50: one outstanding quality cannot buy the rest. |
| Confidence blending | An unverified or stale claim moves the score less than a repeated standardized test. |
| Best discipline in full, others partially | A specialist is not penalised; a multi-sport athlete gets bounded credit. Only the margin over the prior counts, so enrolling in extra disciplines without evidence adds nothing. |
| Weights 0.45 / 0.40 / 0.15 | General capacity and depth in a craft matter about equally; consistent habits matter, but cannot dominate. |
| No volume term | Training more only counts when it shows up as measured performance or as consistency, which saturates. Unit tests assert that 7 sessions a week scores no higher than 3, and that 4-hour sessions score no higher than 30-minute ones. |

An athlete with nothing assessed sits at exactly **1,225** (`0.45×10 + 0.40×10 + 0.15×25`).

**Symmetry across sports.** The eight core attributes carry equal weight. A runner with Endurance evidence and a lifter with Strength evidence at the same score get the same Physical Power; neither is disadvantaged for not doing the other's sport. Each keeps their own discipline rating.

**Rating confidence** measures the quality of the evidence behind what has been assessed (weighted like the rating), not how much has been assessed. Fewer than three assessed core attributes keeps the rating provisional. Provisional ratings are not listed on capability leaderboards and are hidden on public player cards.

Every power snapshot stores the full term-by-term breakdown, and the Power screen shows it.

## 6. Ranks — `config/ranks.ts`, `ranks/eligibility.ts`

Rank is judged on **rank power**: Overall Power computed from *peak* attributes (with current lifestyle). A rank is therefore not lost by resting or changing sport, while leaderboards use current power.

| Tier | Rank | Rank power | Level | Additional requirements |
| --- | --- | --- | --- | --- |
| 1 | Dormant | 0 | 1 | — |
| 2 | Stirring | 1,300 | 2 | — |
| 3 | Wayfarer | 1,700 | 5 | 2 core attributes ≥ 25 |
| 4 | Ridgewalker | 2,400 | 9 | 3 core ≥ 35 · 1 standardized test |
| 5 | Cragsworn | 3,200 | 14 | 4 core ≥ 45 · 3 standardized tests |
| 6 | Stormcrest | 4,100 | 20 | 5 core ≥ 50 · 5 tests · discipline power ≥ 450 |
| 7 | Highwarden | 5,100 | 27 | 5 core ≥ 60 · 7 tests · discipline ≥ 580 |
| 8 | Skyreach | 6,200 | 35 | 6 core ≥ 68 · 9 tests · discipline ≥ 700 |
| 9 | Zenithbound | 7,400 | 44 | 6 core ≥ 76 · 11 tests · discipline ≥ 800 · 1 verified result |
| 10 | Apex Ascendant | 8,600 | 55 | 7 core ≥ 82 · 13 tests · discipline ≥ 900 · 2 verified results |

A rank is the highest tier whose requirements — and those of every tier below — are all met. **XP only ever satisfies the level column.** "Standardized tests" counts distinct standardized assessment types with validated evidence from a standardized test or verified result.

If the evidence a rank rested on is deleted or rejected, the rank is revised and the history row is marked revoked (not deleted), with an audit event.

For leaderboards, ranks are grouped into four brackets: Foothills (1–3), Ridges (4–5), Heights (6–7), Summit (8–10).

## 7. XP and levels — `config/xp.ts`, `xp/compute.ts`

XP is recomputed per calendar day from that day's activities, so edits and deletions need no special handling.

| Rule | Value |
| --- | --- |
| Activity XP | credited minutes × per-type rate (0.6 walking … 1.8 HIIT) × RPE factor (0.85–1.15) |
| Minutes credited per session | capped per type (30–120). Longer sessions are valid and earn no more. |
| Sessions per day | 1st in full, 2nd at 50%, **3rd and later 0** |
| Daily activity cap | 300 XP |
| Only accepted activities | flagged entries earn nothing until reviewed |
| Backdating | manual entries logged > 7 days late are kept in history and earn nothing |
| Sleep | 20 XP inside 7–9 h; 8 XP for a logged night outside it (logging is rewarded, sleeping less is not) |
| Nutrition logged / water target / recovery session | 10 / 10 / 12 XP, once a day each |
| Custom habits | 5 XP, first two per day |
| Daily lifestyle cap | 60 XP |
| Assessment | 40 XP, once per type per 28 days, three per day, never for a flagged result |
| Personal record | 30 XP, two per day; the first entry for a key is a baseline, not a record |
| Milestone | 60 XP, once per day |
| Rediscovery multiplier | up to ×1.3 on that discipline's activity XP, still under the daily cap |

**Level curve:** XP from level L to L+1 = `round10(100 × L^1.4)` — 100, 260, 470, 700 … 2,510 at level 10. Maximum level 100.

## 8. Potential — `potential/estimate.ts`

A 0–100 estimate of how much room for improvement the athlete's *data* shows:

```
score = 30% distance from the top of the scale
      + 25% training age        1 / (1 + masteryHours / 300)
      + 15% gap to peak         ground held before
      + 15% consistency         the Discipline attribute
      + 15% momentum            12-week trend of Overall Power, least squares
```

Bands: *uncharted* (fewer than three assessed core attributes), then *vast* ≥ 70, *high* ≥ 50, *steady* ≥ 30, *refined*. The 12-week projection follows the measured trend when there is one, bounded to −300 … +1,500.

It is recalculated on every run and always shown with its disclaimer: not a genetic limit, not a scientific prediction.

## 9. Forms (races) and classes — `config/races.ts`, `config/classes.ts`, `evolution/eligibility.ts`

**Forms.** Everyone starts Human. Human → Wakened → one of five Attuned forms (Stoneblood, Galeborn, Tidewoven, Emberheart, Duskstrider) → one of two Exalted forms (Solari: breadth; Nocturne: depth in one craft). Requirements combine level, rank, peak attributes, discipline power, mastery hours and lifestyle index.

No form grants a stat bonus: a form changes identity — appearance, lore, titles — not power, so no form is "better". Attuned forms can be **re-attuned** to a sibling the athlete qualifies for, after a 60-day cooldown. Previous forms stay in the evolution history forever.

**Classes.** Vanguard, Bulwark, Shadeblade, Pathfinder, Lumenweaver, Stillhand. Affinity is the weighted mean of the confidence-adjusted attributes a class is built on; a class unlocks above its threshold **and** only when enough of its drivers have actually been assessed. A class cannot be picked as a label. Once held it stays available.

## 10. Reassessment and rediscovery — `reassessment/triggers.ts`, `attributes/mastery.ts`

**Reassessment prompts** never change a score. They are raised when: the athlete asks; two recent test results of the same kind differ by ≥ 20 points; the athlete returns to a discipline; evidence is stale (> 120 days); the training mix shifted sharply (total-variation distance ≥ 0.4 between the last 28 days and the 56 before); or an attribute was never assessed. Standardized protocols are suggested first.

**Rediscovery** opens for 28 days after the first session back from a break of ≥ 90 days in a discipline with ≥ 20 mastery hours (or on the first logged sessions of a discipline with declared prior experience). It gives an XP multiplier of 1.1 / 1.2 / 1.3 by mastery tier and offers a "Rekindling" quest. It grants **no** attribute and no power — unit tests assert that power is identical with and without the history.

## 11. Quests and safety — `quests/evaluate.ts`, `content/quests.ts`

Objectives are a small vocabulary: activity count, minutes, distance, active days, rest days, habit days (sleep in band, water target, meals logged), sleep regularity, assessments completed, personal records. Progress is recomputed from the activities that exist, so deleting an activity lowers it again; a claimed quest that is no longer satisfied has its reward revoked.

Every definition — built-in or written by staff — must pass guardrails before it can be offered:

| Limit | Daily | Weekly | Monthly |
| --- | --- | --- | --- |
| Sessions | 2 | 6 | 24 |
| Active days | 1 | 6 (a rest day is always left) | 24 |
| Minutes | 120 | 600 | 2,400 |
| Running distance | 25 km | 80 km | 300 km |
| Reward | 60 XP | 200 XP | 500 XP |

The vocabulary has no way to express "eat less" or "sleep less"; there are quests for rest days and for sleeping enough. Athlete-created challenges go through the same check.

**Gentle quests** (category `gentle`, engine 1.9.0): `gentle_walk`, `gentle_yoga`, `gentle_mobility`, `gentle_swim`, 10 minutes, **0 XP** (the activity earns its normal XP; there is no bonus and no failure state). One is offered for today only when the athlete, on a period or symptom day, answers "How are you feeling today?" with "Gentle movement"; it is completed quietly (no celebration or push), never counted in the daily set, never sent as a reminder, and never shown to friends.

## 12. Fair comparison — `fairness/compare.ts`

- **Capability boards** (Overall, Physical, Discipline power) use *current* capability, list only developing/established ratings, and are split by rank bracket.
- **Ascent Rate** = share of the athlete's own remaining headroom closed in 28 days: `(end − start) / (100 − start)`. Moving 20 → 28 and 70 → 73 both score 10%, so a beginner and a veteran compete on equal terms.
- **Hall of Legacy** ranks lifetime mastery hours, kept separate from current standing.
- **Rivalries** score on Ascent, Constancy (active days, at most six a week), Momentum (XP, already capped) or Practice (discipline minutes, at most 120 a day).

## 13. Activity validation — `activities/validate.ts`, `activities/duplicates.ts`

Identical for manual entries and imports.

| Outcome | Examples |
| --- | --- |
| **Rejected** (not stored) | Unknown type; start or end in the future; running faster than 25.7 km/h average; sets above 600 kg; heart rate outside 30–230; a single water entry above 3 L; empty logs |
| **Flagged** (stored, unpaid, half-weight evidence, never peak) | Elite pace (running > 20 km/h); estimated 1RM above 4× bodyweight; > 8 h of training in a day; > 7 L of water in a day; manual entry backdated > 60 days |
| **Accepted** | Everything else |

**Duplicates.** Two activities of the same family are duplicates when they overlap by ≥ 70% of the shorter one, or start within five minutes with the same type. A manual duplicate is refused (with an explicit "log it anyway"); an imported duplicate is stored for attribution with status `duplicate` and counted nowhere.

## 13b. Live GPS distance — `geo/route.ts` (`addFix`, `gpsQuality`)

Feeds no progression number directly; it decides the distance a live phone session logs.

- A fix counts only with accuracy 0–50 m (missing accuracy is allowed; negative, iOS's "invalid", is not).
- Fixes in different segments (a manual pause) are never joined.
- A fix implying more than 12 m/s (cycling 30, handcycling 25), beyond the two fixes' accuracy (at least 10 m), is a GPS jump and is skipped. After 3 jumps in a row the track restarts from the new position without counting the jump.
- Accepted fixes more than 15 s apart are a gap: the straight line is still counted (the least the athlete covered) and the gap is recorded.
- `gpsQuality` is `incomplete` when one gap lasts 60 s or more, gaps carry over 5% of the distance, or over half the fixes were refused (sessions under 20 fixes are not judged). The live screen then warns that the distance may be short.
- `movingLengthM` and per-km splits (`splitsFromSamples`) use the same rule: splits are cut from accepted fixes only, and a track restart is never measured, so live distance and split distance agree. Live sessions pass their sport, so ride speeds are not taken for jumps; imported splits are on-foot only.

## 14. Versioning and recalculation

- Each `CalculationRun` records its trigger, the engine version and a structured diff (attribute, power and XP changes with the evidence ids behind them). The app's "Why my numbers changed" screen reads it.
- When `ENGINE_VERSION` changes, each athlete is recalculated on their next visit (`engine_upgraded`).
- A calculation is a pure function of the stored records and a timestamp, so any past result can be reproduced by running the same engine version on the same data.

## 15. A worked example

A new athlete, male, 78 kg, logs a 5 km run in 25:00, effort 7.

1. **Validation**: 12 km/h — accepted.
2. **Derived evidence**: `run_5k` = 1500 s → between the 26:00 (45) and 23:00 (56) anchors → **48.7**; `longest_run` = 5 km → 25. Source `manual_activity` (weight 0.5).
3. **Indicators**: aerobic endurance 48.7 at confidence 0.50; sustained pace 48.7 at 0.30 (a 5 km informs it with trust 0.6).
4. **Attributes**: Endurance value 48.7, coverage 0.4 → confidence 0.5 × 0.76 = 0.38 → effective 24.7. Speed effective 18.4. The other six sit at 10.
5. **Physical index** = ((√24.7 + √18.4 + 6√10) / 8)² ≈ 12.5 → **Physical Power 125**.
6. **Running** specialization: Aerobic Performance 29.4, Distance Performance 17.5, others 10 → index ≈ 16.3 → **163**.
7. **Lifestyle**: one training day in the first week — Discipline is provisional and moves the index slightly above 25.
8. **Overall** = 0.45 × 12.5 + 0.40 × 16.3 + 0.15 × ~29 ≈ 16.1 → **1,609** (from 1,225).
9. **XP**: 25 min × 1.5 × 1.05 (RPE 7) = **39 XP**.

These are the numbers the running app produced for exactly this entry during verification.

## 11. Belt journey — `config/disciplines.ts`, `belts/journey.ts`

Jiu-jitsu, judo and karate carry a **ladder** of belts. Each step has its own colours, how many stripes, degrees or dan grades it carries, and (for jiu-jitsu) the IBJJF minimum age and minimum time at the belt below.

| BJJ grade | Level | Marks | IBJJF minimum |
| --- | --- | --- | --- |
| White | 0 | 4 stripes (+0.2) | — |
| Youth: grey, yellow, orange, green (each -white, plain, -black) | 0.075 … 0.9 | 4 stripes (+0.015) | from 4 / 7 / 10 / 13; held to 15 |
| Blue | 1 | 4 stripes | age 16 |
| Purple | 2 | 4 stripes | age 16 · 24 months at blue |
| Brown | 3 | 4 stripes | age 18 · 18 months at purple |
| Black | 4 | 6 degrees (+0.1) | age 19 · 12 months at brown · degrees after 3, 3, 3, 5, 5, 5 years |
| Coral (7th), coral (8th) | 4.7, 4.8 | — | 7 years at the grade below |
| Red (9th), red (10th) | 4.9, 5.0 | — | 10 years at coral (8th) |

Judo and karate black belts carry dan grades (+0.1 a dan).

- **Current belt** is the most recent entry; time at the belt runs from the promotion to it (stripes do not reset it). The progression run keeps it on `UserDiscipline` for cards, leaderboards and academy rosters.
- **Checks, never refusals.** An entry below the minimum age (birth year only, so never on a birthday that may not have come yet), a youth belt at 16 or older, or a promotion faster than the minimum time is recorded and **flagged**, and its evidence counts at half weight until reviewed. Skipped belts and lower grades are noted only. A coach's entry skips the time check (the IBJJF lets coaches waive it).
- **Self-reported belts** are scaled under the self-report cap (`selfReportMode: 'scale'`), not clipped, so belt order survives: a self-reported black belt scores 73.9, brown 63.2, purple 49.4, blue 34.1. A coach-verified belt scores in full.
- **Coach promotions** (`POST /coach/belt-promotions`, Coach plan): a staff-verified coach relationship for the discipline; a black belt on record to award a belt; any grade awarded must be below the coach's own. Verified at once, and the athlete is notified.
- **Outlook** shows the federation minimum before the next grade as information only. Promotion is the instructor's decision.
- **Academy roster** (`GET /organisations/:id/belts`, organisers): members by belt, time at belt, and who meets the minimum time; mat hours only for members who share their sessions with the organiser as their coach.
- **Achievements:** a stripe or degree, a promotion, 100 h at one belt, a coach-verified belt. XP only.

### Recruiting trophies

Three fellowship achievements for friends brought in with the athlete's invite code (`friends_invited`: 1, 3 and 10). A friend counts once they have signed up with the code **and finished setup** (`Profile.onboardedAt`), so a throwaway account does not count. They carry **0 XP** and touch no attribute, power or rank: an invite never stands in for training. Once earned they are kept (a friend deleting their account does not take one back). The inviter's trophies are re-evaluated when the friend finishes setup. Not an engine coefficient change, so the engine version is unchanged.

Engine 1.4 re-levelled black belt marks (0.2 → 0.1, now degrees) and the self-report scaling; on upgrade, every belt's evidence and label is re-derived from its milestone.

## 11b. Practice ladder — `config/sportFamilies.ts`, `content/achievements.ts`

One family of four trophies per sport (33 families; several activity types can share one, e.g. mobility, stretching and yoga). The condition is `sport_days`: **distinct local days with an accepted session** in the family, at **10 / 50 / 150 / 400** days (Starter, Regular, Devotee, Lifer). Keys are `practice_<family>_<tier>`. 0 XP: a trophy never stands in for training. Not kept once earned: deleting the sessions takes the trophy back, like the other record-based ones. Steps, sleep, nutrition, hydration, recovery, habits and "other sport" belong to no family. Engine 1.5.0 backfills existing athletes on the upgrade recalculation, without a celebration or notification (`SyncContext.quiet`).



## 11b2. Stickers — `content/stickers.ts` (engine 1.9.2)

Mascot stickers are expression, never progression: they give no XP, power or rank, and nothing paid looks like something earned.
- **Session vibes** (14): free for everyone, always. The share sheet suggests one per session (`suggestVibe`: a record, then a trophy or medal, a competition, 90 minutes or more, a start before 7:00, then the sport's character).
- **Sport stickers** (`SPORT_STICKERS`): earned. The base sticker of a sport needs **5 days** in its family; variants follow the practice ladder's days (10 / 50 / 150 / 400). Jiu-jitsu: blue belt at 10 days, purple at 50, black at 400. It is a cartoon of commitment, not a grading. One sticker can have several families (racket: tennis or padel; swimming: swimming or para swimming).
- **Ownership is computed, never stored** (`ownedStickerIds`): owned when any rule holds, either the days in one of its families or the matching `practice_<family>_<tier>` trophy. Existing athletes get everything they qualify for at once. Like the practice trophies, deleting the sessions can take a sticker back.
- Sports without art are still listed in the book ("art on the way"). When their art ships, anyone who qualifies already owns it.
- PATCH bump: no numeric output changed, so no recalculation.

## 11b3. Body map muscles — `config/muscles.ts` (engine 1.9.4)

Working sets per muscle: a full set for each muscle an exercise mainly works, half a set for each one that helps. Warm-ups don't count.
- A custom exercise carries what its owner picked: up to **4 main muscles** (`MAX_CUSTOM_MUSCLES`) and up to **8 helping muscles** (`MAX_CUSTOM_SECONDARY_MUSCLES`), the same split the catalogue uses. A muscle in both lists counts as main. With no main muscle picked it falls back to its movement group.
- Exercises saved before helpers existed have main muscles only and count as before.
- PATCH bump: no persisted calculation changed, so no recalculation.

## 11c. Signature trophies — `content/signature.ts`

55 sport feats (35 from `docs/plan/reward-art.md` section 3.2, H3 in engine 1.7.0, 19 family hours ladders in 1.8.0), each a single medal (`sig_<ID>`: R1–R4, K1) or a ladder (`sig_<ID>_<tier>`, bronze to platinum; H1 and K2 have three tiers). The condition is `sport_metric`: a named metric at or past a value, or under it for times (`lower`). `signatureMetrics` computes the metrics from **accepted** sessions; assisted sessions never count, and indoor rides and pushes give no distance. Details:

- One-run distances (R1–R4, A1) accept a run within 1% of the standard distance, as personal records do. Run times (R6, R7) use the same Riegel conversion down to 5 and 10 km as records.
- Lifts (L1–L4) are the best estimated 1RM from working sets of load exercises; the total needs all three. Tonnage (L5) is working sets, all exercises. L6–L8 are the best single set of pull-ups, push-ups, or plank hold.
- H1 counts the hybrid hub's absolute combos (bodyweight ones are left out, so 3 tiers). H2 counts accepted Cindy, Helen, 2 km row and 5-minute burpee results, plus (1.7.0) every accepted WOD or CrossFit session logged under a benchmark name (`BENCHMARK_WODS`: Fran, Cindy, Murph, Grace…; the name may carry a suffix such as "Fran RX"). H3 (WOD Logbook, 1.7.0) counts accepted WOD and CrossFit sessions: 10, 50, 150, 400.
- Family hours ladders (1.8.0), metric `hours_<family>`: accepted hours in one sport family (`config/sportFamilies.ts`, assisted sessions included), 10, 50, 150, 400 hours. For the families with no feat of their own: T1–T9 football, basketball, volleyball, rugby, handball, wheelchair basketball, wheelchair rugby, sitting volleyball, boccia; P1 tennis, P2 padel; M1 karate, M2 striking; G1 climbing; U1 surfing, U2 snow sports; D1 dance; Y1 mobility and yoga; Q1 seated strength. Judo and wrestling already count toward B1 (mat hours). The app shows each with its sport's emblem on the tier rim.
- B1 is total hours of jiu-jitsu, judo and wrestling. B2–B4, K1, K2 read the BJJ log (rolls, distinct finishes, open mats, competitions, best medal).
- X1 counts session groups with two or more legs; X2 the sport families practised.

All 0 XP, not kept once earned (like the other record-based trophies). Engine 1.6.0 backfills them quietly on the upgrade recalculation (1.7.0 likewise for H3 and the benchmark WODs, 1.8.0 for the hours ladders). Trophies the history before a session already met are granted quietly too, and not credited to that session. A session's share card shows only the top tier of each ladder it reached (`topTiers`). The profile's trophy count includes them, a ladder counted once (as the trophy room counts tiles), and "next trophies" shows at most one. The trophy room groups practice and signature trophies by `SPORT_SECTIONS` (`sportSectionOf`) instead of one Craft list. The best one held (highest tier, a marathon counts as platinum) can be shown as the profile badge (`featuredBadge: 'trophy'`).
