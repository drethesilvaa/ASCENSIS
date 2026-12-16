# CrossFit audit: what athletes cannot log today

Date: 2026-12-16. Based on reading the code (not on a device) plus web research. Nothing has been changed.

## Verdict

The complaint is fair. The set logger is a strength logger: **exercise → reps, weight or seconds, RPE**. A WOD is a **prescription** (format, movements, loads) plus a **score**. Ascensis stores neither for a self-logged CrossFit session.

## What exists

- `crossfit` activity: name (free text, 80 chars), sets, duration, rounds, RPE, notes.
- 74 exercises, plus custom ones in three modes: weight, bodyweight, hold.
- A round counter on the live screen.
- Named benchmarks (Fran, Murph, DT and others) counted for one achievement by name.
- Cindy and Helen as assessments.
- Coach "hybrid" workouts with For time, AMRAP, EMOM and Rounds.

## Gaps

### Structure and score (the main problem)

1. **No WOD format** when self-logging: For time, AMRAP, EMOM, E2MOM, Tabata, intervals, chipper, ladder, "death by", max load. Only coaches have four of these.
2. **No score type.** No "rounds + reps" (rounds are a whole number, limited to 60), no time cap with reps completed, no total reps, no calories, no tiebreak.
3. **No Rx / Scaled / Rx+**, although the CrossFit hub text says these details stay with each result.
4. **No WOD records.** A faster Fran is not a personal best: `derive.ts` creates no record from a WOD's name, time or rounds.
5. **One block per exercise.** New sets are grouped under the exercise, so couplets, EMOM order and "strength then metcon" in one session cannot be shown as done.

### Set options

6. **No distance, calories or time as a measure**, so rowing, running, SkiErg, bike, carries and sled cannot be logged properly, also as custom exercises.
7. **No percentage of 1RM**, although the app already estimates 1RM.
8. **No set style:** strict, kipping, butterfly; touch-and-go, unbroken, hang, power, squat, deficit, pause.
9. **No tempo** (for example 31X1), **no complexes** (1 clean + 2 front squats + 1 jerk as one set), no failed or missed lift.
10. **No equipment or target:** box height, wall ball target, dumbbell or kettlebell pair, vest weight, band or other scaling.

### Coach and routing

11. A coach's hybrid workout is logged as `wod`, which belongs to **Hybrid Fitness**, not CrossFit. A CrossFit athlete following their coach gets no CrossFit credit.
12. Two near-identical entries in the picker: "WOD / conditioning" and "CrossFit / WOD".

### Movements missing from the catalogue

| Area | Missing |
|---|---|
| Weightlifting | Overhead squat, clean, squat clean, hang power clean, hang snatch, hang power snatch, push jerk, split jerk, sumo deadlift high pull, cluster, front rack lunge, overhead lunge |
| Dumbbell, kettlebell | DB snatch, DB clean & jerk, DB thruster, devil press, man maker, KB clean, KB snatch |
| Gymnastics | Toes-to-bar, knees-to-elbows, chest-to-bar, bar muscle-up, ring muscle-up (today only "Muscle-up"), ring dip, strict and kipping variants, handstand walk, wall walk, rope climb, GHD sit-up |
| Jumps and conditioning | Double-under, single-under, box step-over, box jump-over, burpee over bar, burpee box jump-over, broad jump, bear crawl |
| Monostructural | Row, SkiErg, Echo or Assault bike, run, shuttle run, swim |
| Odd object | Sled pull, sandbag clean, D-ball over shoulder, yoke carry |

### Search

13. Search matches the exact English name only. Add aliases: T2B, C2B, K2E, HSPU, BMU, RMU, DU, SU, OHS, SDHP, C&J, WB, KBS, GHD.

## What to introduce, in order

All additions are optional fields, so old app builds keep working. Estimates are for Claude building with tests and pt-PT strings, not device testing or store review.

**1. Movements and aliases** (under an hour). The table above plus `aliases` on `ExerciseDef`. Ships over the air; engine version bump. Old builds will show a plain key for new exercises logged elsewhere, so check that first.

**2. WOD score** (a few hours). `metrics.wod = { format, scoreType, timeSec, rounds, extraReps, loadKg, capped, division: 'rx' | 'scaled' | 'rx_plus', scalingNote }`. Benchmark records per name **and division**. Fix gap 11. This answers most of the complaint.

**3. Measures and set options** (a few hours). Exercise modes `distance` and `calories`; optional set tags (strict, kipping, unbroken, touch-and-go), tempo, percentage of 1RM, height.

**4. WOD builder** (about a day). Reuse the coach's hybrid block editor for athletes; prefilled benchmark library (Girls, Heroes, Open); complexes; EMOM and Tabata timers.

**Later:** box leaderboard per WOD and division, built on organisations.

## Before building

Ask 3 to 5 athletes to send the last whiteboard or app screenshot they could not log. That tests this list against their box, which may use its own terms or Portuguese ones.

Keep athlete-facing names in English (Thruster, Toes-to-bar); translate only the explanations.

## Research limits

Searches confirmed the core formats, the main benchmarks, score types and several Open movements. The set-style terms, tempo notation and much of the movement table come from general CrossFit knowledge. Verify loads for any benchmark library against crossfit.com.

Sources: [CrossFit movements](https://www.crossfit.com/crossfit-movements), [glossary (BoxRox)](https://www.boxrox.com/crossfit-explained-amrap-emom-wod/), [WOD formats](https://www.wodbuilders.com/en/guides/what-is-a-wod), [SugarWOD scoring](https://help.sugarwod.com/hc/en-us/articles/360000708128-Workout-Scoring-Options), [benchmarks](https://gymdesk.com/blog/crossfit-wods), [2025 Open 25.3](https://games.crossfit.com/workouts/open/2025/3?division=1).
