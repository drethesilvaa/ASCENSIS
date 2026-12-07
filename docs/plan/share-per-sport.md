# Sharing per sport: audit and proposal

2026-12-05. Reality edition, the uncommitted share code on `main`. **Items 0 to 6 of the proposal are now built** (see [../STATUS.md](../STATUS.md)); sections 1 and 2 describe the app before them. Only the ideas that need new data are open.

## Answer

No. Apart from BJJ, no sport has a design of its own. One set of templates draws a list of generic numbers, and what a session gets depends only on how many numbers it has and whether it has a route or splits.

- **Running** gets all 17 stickers (GPS route, splits, town), plus map and map card. Walking and wheelchair racing get the same when they have a GPS route.
- **BJJ** is the only sport with its own art: roll tape, medal, belt colour, gi / no-gi weave, competition record.
- **15 sport, fitness and mobility types** logged by hand have one number (time) and 4 stickers: Bold, Capsules, Start time, Ticket. Two of those show no number.
- **Lifting and WODs** reach the image as totals only. Exercises, reps, weights and holds never do, although friends see them in the feed.

## 1. Per activity type

"Full" is a manual log with every field of the type filled (`config/activities.ts`), run through `shareDataFromDetail`, `heroOf` and `availableStickers`. Imports add calories (any type), distance (any type that Apple Health gives one) and a route (route types).

Sticker sets:

| Set | Numbers | Stickers |
| --- | --- | --- |
| **0** | none | Bold, Start time, Ticket (3) |
| **1** | 1 | set 0 + Capsules (4) |
| **2** | 2 or 3 | set 1 + Big numbers, One line, Column, Side, Table (9) |
| **4** | 4 or more | set 2 + Grid (10) |
| **+R** | route | Route and numbers, Route, Route and side, Route and table, Route behind (+5); Town once looked up (+1); map and map card |
| **+S** | splits | Splits (+1) |

| Activity | Hero (full) | Other numbers | Set | Route / splits possible | Its own, or wrong |
| --- | --- | --- | --- | --- | --- |
| running | distance | pace, time, elevation | 4 | +R +S | Splits is the default sticker |
| walking (and hikes) | distance | pace, time, elevation | 4 | +R, +S from GPS or import | |
| cycling | distance | avg speed, time, elevation, avg power | 4 | +R | speed, not pace |
| handcycling | distance | **pace /km**, time, elevation, power | 4 | +R | should be speed |
| wheelchair_racing | distance | pace, time | 2 | +R +S | |
| swimming | distance in km | **pace /km**, time | 2 | +R (import) | should be metres and /100 m |
| para_swimming | distance in km | **pace /km**, time | 2 | +R (import) | same |
| rowing | distance | **pace /km**, time, avg power | 4 | +R (import) | should be /500 m |
| skiing | distance | **pace /km**, time, elevation | 4 | +R (import) | pace means nothing; vertical is buried |
| surfing | time | none (import: **pace /km**) | 1 | +R (import) | |
| other_sport | distance | **pace /km**, time | 2 | +R (import) | typed sport name missing on stickers |
| football, rugby | distance | **pace /km**, time | 2 | none | pace is awkward |
| strength_training | volume | time, sets | 2 | none | no exercises |
| seated_strength | volume | time, sets | 2 | none | no exercises |
| bodyweight_training | time | sets | 2 | none | no volume, reps or holds |
| core_training | time | sets | 2 | none | holds missing |
| wod | volume (time if unweighted) | time, sets, rounds | 4 | none | name only on cards; volume leads |
| crossfit | volume (time if unweighted) | time, sets, rounds | 4 | none | same |
| hiit | time | rounds | 2 | none | |
| bjj | rolls, or match record | time, subs | 2 (competition: 1) | none | tape, medal, belt, weave, favourite finish |
| judo, wrestling, karate, martial_arts | time | rounds | 2 | none | rounds never lead |
| basketball, tennis, padel, volleyball, handball, dance | time | none | 1 | none (import with distance: set 2 with **pace**) | |
| wheelchair_basketball, wheelchair_rugby, sitting_volleyball, boccia | time | none | 1 | none | |
| climbing | time | none | 1 | none | grade typed in the label is missing on stickers |
| mobility, stretching, yoga | time | none | 1 | none | |
| steps | steps | none | 1 | none | |
| sleep, recovery | time | none | 1 | none | share offered on non-training logs |
| nutrition, hydration, habit | **empty** | none | 0 | none | blank number area |

With imported calories every row gains one number, so set 1 becomes set 2.

Other entry points:

- **Session recap:** the post card from the same builder, shown for training sessions only.
- **Profile photo:** no route, splits, calories, XP or highlight. BJJ shows time and **"Rounds"** (hero: time) instead of rolls and subs.
- **Assessments and baseline:** score and result, or the best three scores. No sport-specific art.
- **Sport hubs** (BJJ, strength, running, hybrid, CrossFit): no share entry point.

## 2. Gaps

### Logged data that never reaches an image

| Data | Types | Note |
| --- | --- | --- |
| Exercises, reps, weight per set, hold seconds | strength, seated, bodyweight, core, wod, crossfit | the biggest gap; warm-ups should stay out |
| WOD or session name | all stickers | story, post and map cards show it; stickers print the type name |
| Record value (e.g. est. 1RM in kg) | lifts, bodyweight, run, ride, swim | only "New record · name", first record only, and on stickers only Bold |
| XP | stickers | cards and map card only |
| BJJ technique of the day, class / open mat, division, belt stripes | bjj | colour and weave only |
| BJJ tape, medal, match record | most stickers | tape: poster and Bold only. Medal: poster only. In a competition the record is only the hero of cards and Bold; Capsules shows just the time |
| Rounds as the headline | hiit and combat sports | `heroOf` has Rolls but not Rounds in its order |
| Meals, water, sleep quality | lifestyle | probably right to leave private |

### Wrong or awkward

1. **Handcycling shows pace.** `photoStats` tests `typeKey === 'cycling'`; the live screen already uses `SPEED_TYPES` (cycling, handcycling).
2. **Swim, row, ski, surf, team and racket pace is per km** ("22:00 /km" for a 1.5 km swim, pt "Ritmo"). Same function feeds profile photos and the feed.
3. **Imperial users get km, kg and /km** on every shared image: `photoStats` takes no unit preference. `docs/plan/share-designs.md` section 3 asks for the athlete's units.
4. **pt-PT tile labels are too wide** on story and post cards with three tiles (72.7 pt of room): "VELOCIDADE MÉDIA" (115), "POTÊNCIA MÉDIA" (101), "FINALIZAÇÕES" (85). With one line they will be cut. It affects cycling, rowing and BJJ with calories. The first two also overflow the map cards' columns (97 pt). English fits.
5. **BJJ from a profile photo** loses rolls and subs (see above).
6. **Empty cards** for nutrition, hydration and habit.

Portuguese words checked and fine: Distância, Ritmo, Tempo, Desnível, Séries, Volume, Rondas, Rolas, Finalizações, Passos, Registo de combates, record names (e.g. "Agachamento · 1RM estimado") and all 45 type names.

## 3. Proposal

Size: S under half a day, M about a day, L several days. Items 0 to 6 are JavaScript only, use data already recorded and need no API change.

| # | Design | Types | What it shows | Size |
| --- | --- | --- | --- | --- |
| 0 | **Fix the numbers** (not a design) | many | speed for handcycling; /100 m and metres for swims; /500 m for rowing; no pace for ski, surf, team, racket and other; athlete's units; shorter pt tile labels; BJJ photo stats; no share on empty logs | M |
| 1 | **Lift sheet**: sticker and card art | strength, seated, bodyweight, core | exercises with sets × reps @ weight or hold time, top set marked, volume as hero. Cap at about 6 lines, "+N more" | M |
| 2 | **WOD board** | wod, crossfit, hiit | name large ("Fran"), time, rounds, movements as a whiteboard. Reuses item 1's grouping; puts the name on stickers | S–M |
| 3 | **Record sticker** | any session with a record | record name and value, large | S |
| 4 | **Fight designs** | bjj; judo, wrestling, karate, martial_arts | BJJ: tape sticker, competition sticker (medal, record, event, division), belt with stripes, technique of the day. Others: rounds as hero with a round tally | M |
| 5 | **Name and sport sticker** | the 15 time-only types first | big sport icon, session name ("6b+ boulder"), time, XP. Lifts them from 2 useful designs to 3 or more | S |
| 6 | **Water and snow** | swimming, para_swimming, rowing, skiing | metres with /100 m; /500 m with power; vertical metres as hero. Mostly hero and label rules once item 0 is in | S |

Suggested order: 0, 1, 2, 3, 4. Item 0 first because the new designs would otherwise print the same wrong units.

Decisions to take for items 1 and 2: whether weights show by default (a switch like heart rate would be cheap), and that effort per set stays private.

### Needs data Ascensis does not record (additive engine, API and form work; deploy the API first)

| Idea | Missing | Size |
| --- | --- | --- |
| Scoreboard for racket and team sports | result, score, goals | M–L |
| Climbing pyramid | grades and sends (today only free text) | L |
| True WOD score | for time or AMRAP, extra reps, scaled / Rx. Today "time" is the session's length | M |
| Pool swim sheet | pool length, laps, strokes | L |
| Ride or ski elevation profile | altitude along the route (only total climb is stored) | M–L |

## How this was checked

Run (throwaway tests outside the repo, against the engine source):

- `shareDataFromDetail`, `heroOf` and `availableStickers` on a full and a time-only sample of all 45 types, in en and pt; imported-style samples (walk, swim, surf, tennis, lifting); a BJJ competition; profile photo samples; record highlights from `deriveFromActivity`; a run with a realistic route (all 17 stickers).
- `photoStats` and `MEDAL_NAMES` were copied out of their React Native files by script and run unchanged.
- Label widths measured from the app's Inter SemiBold font file at the card's sizes.
- `apps/mobile/test/share-designs.test.ts`: 10 passed.

Read in code only: which template draws what (tape, medal, highlight, XP, session name), entry points and recap gating, health import metrics (iOS provider; Android not read), route and split types, friends feed payload. Nothing was rendered on web, simulator or phone, so truncation and layout are not seen on screen.
