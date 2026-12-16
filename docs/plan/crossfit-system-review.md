# CrossFit system review

Date: 2026-12-16. Covers the uncommitted working tree (engine 1.10.0): workouts, training log, records, XP, trophies, hub, board, coach and watch paths. Follows [crossfit-audit.md](crossfit-audit.md), whose gaps are largely built.

## Checks run

Typecheck passes. Unit tests: engine 490, API 85, mobile 195. API e2e filtered to `wod`, `crossfit-board`, `coach`: 29 passed. Score findings below were reproduced against the built engine. Nothing was tried on a screen, phone or watch.

## Fix before release

1. **A blank WOD time becomes the session length.** A 60 min class logged as Fran For time Rx, without the WOD time, records Fran = 60:00 (`activities/wod.ts`, `wodRecord`). Proposal: no time record unless the WOD time is entered.
2. **Scores have no plausibility check.** Accepted, not held for review: Fran in 1 s, Fran WOD time of 2 h inside a 10 min session, Grace at 1000 kg, Cindy at 500 rounds. Each sets a record, can pay 30 XP when it beats an earlier one, and appears on the club board. Proposal: per-benchmark bounds that flag, and reject a WOD time longer than the session.
3. **The club board mixes men and women.** The key is name, division and format; Rx loads differ by sex (`wod-board.ts`, `clubs.controller.ts`). Proposal: split the board by the sex used for the loads.

## Training log

4. **WOD movements earn no training credit.** Benchmark and builder movements are stored in `metrics.wod.blocks`; records, volume, muscles and the share image read only sets. Fran picked from the list counts no thrusters or pull-ups.
5. **"Repeat last session" drops the WOD**: name, format, movements and rounds are not copied (`log/[type].tsx`, `repeatLast`). No way to save a WOD as a template.
6. **A watch or health CrossFit class arrives as HIIT** (`crossTraining`), with no score fields and no CrossFit credit. There is no CrossFit watch sport.

## Rewards and progress

7. **The CrossFit hub ignores logged WODs.** It lists assessments only: no sessions, benchmark times, records or trend. A logged Cindy or Helen does not fill the Cindy or Helen assessment.
8. **XP is time and effort only**, as designed. The score changes nothing except a record (30 XP, at most 2 a day, first result is the baseline). A 5 min Fran logged alone pays about 9 XP.
9. **Benchmark names disagree.** "Murph (vest)" and "Murph half" count for the trophy but set no record.
10. **Coach WODs count as CrossFit only with a verified CrossFit attestation**; otherwise they are logged as `wod`, under Hybrid Fitness.

## Not checked

Benchmark loads and schemes against crossfit.com (the status log says they were written from memory), timer behaviour with the screen locked, timer sound (there is none), pt-PT on screen, the coach screens.

## Fixed

Items 1 to 3 (engine 1.10.1). See `docs/STATUS.md`.

## Order

1, 2 and 3 first, before the board ships. Then 4 and 7, which decide whether it feels like a CrossFit app. Then 5, 6, 9 and 10.
