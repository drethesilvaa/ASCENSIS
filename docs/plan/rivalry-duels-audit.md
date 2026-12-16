# 1v1 rivalries and test duels: audit and proposals (2026-12-16)

Scope: working tree on this date, including uncommitted changes. Read the code and ran the built engine's scoring. Did not run the app, the tests or production.

## What each athlete sees today

| Item | Test duel | Other rivalries |
|---|---|---|
| Rival's total | yes (0–100 points) | yes |
| Rival's day-by-day | running best points | running total |
| Reps / time / load | **no** (by design, `TEST_DUEL`) | no |
| Attempts, when, how recorded | no | no |
| Why a result of mine did not count | **no** | no |

## Findings

### High
1. **No way to understand a loss.** Only points are returned (`rivalries.controller.ts`, `view` and `details`).
2. **No proof.** A typed number with source `standardized_test` (the default) counts. The only check is `suspiciousBeyond` (push-ups: over 120 is held).
3. **Different rep counts tie.** Points are rounded and flatten at the top. Max push-ups, from the engine:
   - Male: 80 and 81 reps = 92; 100, 101 and 120 reps = 99.
   - Female: 60 reps and above = 99.
4. **Results silently score nothing.** Self-reported, flagged, derived from a session, or dated before day 1 (the day after acceptance) all give 0, and neither the test screen nor the duel says so (`duelResults`, `countsForDuel`).
5. **Blocking does not stop an active duel's view.** `GET /rivalries/:id` has no block check (only create and cheer do). Matters much more once more data is shared.

### Medium
6. **Settlement is final while review is pending.** A flagged result approved after settlement does not change the winner.
7. **Final score and chart can disagree.** Scores are stored at settlement, but `details` recomputes the daily series from current data, so a later delete or rejection changes the chart only.
8. **Rival's new result is only announced on a lead change**, only 9:00–21:00, at most once a day.
9. **Unfriending does not end a running duel.** Acceptable for scores; decide again if values are shared.
10. **Same points, different reps.** Female anchors are scaled (`femaleFactor` 0.6): 40 reps = 84 female, 63 male. Showing reps without explaining this would look like a bug.

### Low
11. The accept narrative is English only (already noted in STATUS).

## Research

- Apple Watch 1v1 competitions show both sides each day's points, only between people who already share activity ([guide, third party](https://movetogetherfitness.com/blog/apple-watch-group-competition)).
- CrossFit Open accepts affiliate, judge or video validation, against published movement standards ([third-party judging guide](https://crossfitbc.com/crossfit-open/judging/)).
- Comparing with far stronger targets lowered motivation that day ([daily-assessment study](https://rdw.rowan.edu/cgi/viewcontent.cgi?article=1318&context=csm_facpub), about step targets, not duels).
- Leaderboard use was linked to more activity partly through social comparison ([SHAPE-UP trial](https://www.researchgate.net/publication/306026414_Support_or_Competition_How_Online_Social_Networks_Increase_Physical_Activity_A_Randomized_Controlled_Trial)).
- STEP UP (2019): competition reportedly beat support and collaboration ([secondary summary](https://getfitcraft.com/science/competition-vs-collaboration); primary paper not checked).

Not found: anything on camera rep counting or how duel losers respond.

## Proposals

### Phase 1: duel ledger (the transparency ask)
Both athletes see every attempt at the duel's test inside the window:
`value · points · day and time · protocol/verified · counted, or why not`.

Plus a "why" line: "Rui: 41 reps (64 pts). You: 38 (61). 3 reps draws, 4 leads." Compute the target on the server from the scoring anchors.

- Consent: the send and accept screens say exactly what the other person will see, for this test only.
- Additive: new `Rivalry.shareValues Boolean @default(false)`, set only by app builds that show the consent text. Running duels and old builds stay points-only. If either side is on an old build, the duel stays points-only.
- Never shared: bodyweight, notes, protocol details, anything outside this test and window.
- Block: hide the ledger and values immediately.
- Also: on the test screen, "Counts for your duel with Rui" (or why it will not); a push when the rival records a result.
- Update the duel copy ("measured values stay private"), en and pt-PT, and `docs/API.md`.

### Phase 2: fairness
- Tie-break on unrounded score, then raw value when the scale is the same for both (engine change: bump version, update `PROGRESSION.md`).
- Re-settle or hold settlement while a counting result is under review.
- Freeze the daily series and the ledger at settlement.

### Phase 3: trust
- Optional video per attempt, visible only to the rival, with a "question this result" action that goes to the existing review queue. Needs storage, moderation and retention decisions.
- "Video required" as a duel option.
- Later: camera rep counting (not researched).

### Phase 4: other rivalry types
Per-day breakdown for both sides: Practice (sessions and minutes counted vs capped), Constancy (days counted), Momentum (XP by category only, so sleep or nutrition logs are not exposed), Ascent (which attributes moved).

## Decisions for the owner
1. Values shared by default in new duels (recommended, with consent at send and accept) or opt-in per duel?
2. Video: optional (recommended) or required?
