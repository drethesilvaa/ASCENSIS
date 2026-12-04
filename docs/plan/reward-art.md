# Trophy and badge audit, and a 7-day Higgsfield art plan

Written 2026-12-04. Reality edition only. **Nothing has been generated and no credits have been spent.** The art list in section 5 needs your approval first.

## Summary

- Today there are **44 achievements, and only 10 have painted art** (all of them mind games). Training, sport, social and measurement trophies are line icons or code-drawn shapes.
- **No sport has a trophy of its own.** Sport hubs have 34 milestones (lifts, runs, mat hours, hybrid combos) shown without art. Most of the 33 sport families have nothing at all.
- Most of what is proposed here can be unlocked from **data you already store**. The exceptions are mainly climbing grades and match results.
- Higgsfield balance: **257 credits** (Plus plan). One shippable badge (GPT Image 2.6, high, 1k, transparent) quotes at **1.25 credits**.
- Recommended: spend the credits on **130 finished images** (existing gaps, then every sport, then signature sport medals, then the top feature emblems). Most of the art can ship before the unlock rules are written.

### Decisions for you

| # | Decision | Recommendation |
| --- | --- | --- |
| 1 | Approve the art list and budget (section 5) | Approve P0–P4 (about 256 credits) |
| 2 | One medal style for everything | The engraved enamel medallion of your streak and games medals |
| 3 | Upload two or three of your own medals to Higgsfield as style references | Yes; it is the best way to keep the set consistent |
| 4 | XP on the new sport trophies | 0 XP, so a backfill cannot jump anyone's level |

## 1. What is rewarded today

| System | How many | Where defined | Art today |
| --- | --- | --- | --- |
| Achievements (journey 10, craft 8, measure 4, fellowship 6, legacy 6, mind 10) | 44 | `engine/src/content/achievements.ts` | **10 painted** (`assets/badges/achievements/`), 34 without: a line icon in the list, a vector medal in the trophy room |
| Completed challenges (individual, friends, guild, community, organisation) | unlimited | `Challenge`, `ChallengeParticipant` | Vector rosette tinted by objective. No painted art |
| Quests (8 daily, 16 weekly, 3 monthly, 3 milestone, 6 guild, 3 friends, 1 community) | 40 | `engine/src/content/quests.ts` | None |
| Ranks | 10 | `config/ranks.ts` | Painted, 256–352 px (`assets/art/ranks/`) |
| Athlete profiles (forms) | 9 | `config/races.ts` | Painted, 720 px, mixed styles |
| Classes | 7 | `config/classes.ts` | Painted, 720 px (Strategist included), mixed styles |
| Mind badge | 1 | `ProgressionBadge.tsx` | Painted |
| Belts and grades (BJJ 21 steps, judo 7, karate 8) | 36 | `config/disciplines.ts` | Drawn in code. Good as is; no art needed |
| Level ups | open | `xp` | A large numeral |
| Personal records (e1RM, reps, holds, run 1k to marathon, longest run/ride/swim, 100 m and 400 m swim) | open | `activities/derive.ts` | Bolt icon |
| Mastery tiers (1, 20, 100, 400, 1000, 2500 h) | 6 | `attributes/mastery.ts` | None |
| Sport hub milestones: strength 13, running 11, BJJ mat hours 6, hybrid 4 | 34 | `sports/hubs.ts`, `bjj/bjj.ts` | None (CrossFit hub has no milestones) |
| BJJ competition medals (gold, silver, bronze) | 3 | `bjj/bjj.ts` | No painted art |
| Guild leagues (bronze to diamond) | 5 | `content/guilds.ts` | Coloured pill |
| Guild banner frames | 6 | `content/guilds.ts` | Drawn in code |
| Guild weekly streak, guild duels, rivalries, test duels | — | API `social` | No art |
| Mind games (Sudoku, math sprint, daily streak) | 2 games | `config/games.ts` | Covered by the 10 painted medals |
| Sport header banners (not rewards) | 32 families, dark and light | `components/art/sportHeaders.ts` | Complete |

### Problems found in the existing art

1. **The unlock celebration never shows painted medals.** `Celebration.tsx` draws an icon for `achievement_unlocked`, even for the 10 that have art. This is the cheapest visible win.
2. **Three styles are mixed** across the profile and class badges: flat rings (agility, endurance, complete, habit builder), free-floating objects (the Powerhouse hammer, the Power Athlete comet) and engraved medallions (Mind, Strategist, all 10 achievement medals).
3. Rank art is small: 256 px shown at up to 150 pt is slightly soft on 3x screens.
4. `assets/art/ranks/{foothills,ridges,heights,summit}.png` are not referenced by the app, and heights and summit are cut off at the edges. `ART_PIPELINE.md` still says they are used.

## 2. Rules for new trophies

These follow what the engine already does (`achievements.ts`, `PROGRESSION.md`).

- **Lifetime counts, never unbroken training streaks.** Missing a day costs nothing and rest stays honoured. Count *days practised*, not sessions, so splitting a workout earns nothing.
- **Do not reward** weight loss or any bodyweight change, how progress photos look, eating less, sleeping or drinking more than the target, training through a pause, injuries, getting submitted, or paying for a subscription.
- **Privacy:** friends see the trophy room. Anything relative to bodyweight (2× bodyweight deadlift, FTP in W/kg, bodyweight combos) would reveal it, so it stays in the private sport hub and gets no public trophy.
- **Absolute-load trophies need a low first tier**, because 60/100/140 kg alone leaves many athletes out.
- **Adaptive sports get the same ladder and distance medals** as the others.
- **Self-reported data** (rolls, competition medals) is fine for cosmetic trophies with 0 XP.

### Implementation notes (needed when the rules are built)

- **This is a lot of definitions.** The practice ladder alone is 132 (33 sports × 4 tiers), and the tables in section 3 add a few hundred more. The current screens would list every one. Group tiers into one medal per family, and show sports the athlete practises first.
- **Keep old app builds unchanged.** Have the API send the new trophies only to builds that ask for them (an `include` parameter, as the feed does). Otherwise old builds either list hundreds of unpainted trophies (existing categories) or count trophies they hide (a new category).
- **Backfill would flood people.** `grantAchievement` sends an event and a notification per unlock. Add a silent backfill before adding any of these.
- New condition kinds need facts in `syncAchievements`, a decision on revocation (`KEPT_KINDS`), pt-PT text, `docs/PROGRESSION.md` and a version bump. The API deploys first.
- Draw tiers as **two layers** in `TrophyMedal` (shared tier rim plus sport emblem). That is 4 rims and one emblem per trophy instead of four images per trophy.
- Painted medals add about 65 KB each at 512 px; 150 layers is roughly 10 MB in the bundle and the over-the-air update. Consider 384 px for emblems.

## 3. Gap list and proposals

Data column: **✅** already stored (needs a definition and a fact) · **🟡** stored, needs a new calculation · **🔴** needs data the app does not capture.
Tiers read Bronze / Silver / Gold / Platinum unless stated.

### 3.1 Every sport: the practice ladder (✅)

One emblem per sport, four tiers: **10 / 50 / 150 / 400 days practised.** Suggested names: "{Sport} Starter / Regular / Devotee / Lifer".

33 emblems: running · walking and hiking · cycling · swimming · rowing · strength (with bodyweight) · conditioning (WOD, HIIT, core) · CrossFit · BJJ · judo · wrestling · karate · striking · football · rugby · basketball · volleyball · handball · tennis · padel · climbing · surfing · snow sports · dance · mobility and yoga · wheelchair racing · handcycling · para swimming · seated strength · wheelchair basketball · wheelchair rugby · sitting volleyball · boccia.

### 3.2 Signature trophies per sport

| ID | Sport | Name | Unlock rule and tiers | Data |
| --- | --- | --- | --- | --- |
| R1–R4 | Running | First 5K / 10K / Half / Marathon | One run covering the distance (single medal each) | ✅ hub |
| R5 | Running | Road Miles | 100 / 500 / 1000 / 2500 km total | ✅ hub |
| R6 | Running | Quick Five | 5 km under 35 / 30 / 25 / 20 min | ✅ records |
| R7 | Running | Fast Ten | 10 km under 70 / 60 / 50 / 40 min | ✅ records |
| W1 | Walking | Long Walker | 100 / 500 / 1000 / 2500 km | ✅ |
| W2 | Walking, running | Everest on Foot | 1000 / 4000 / 8849 / 25 000 m of climb | ✅ elevation |
| W3 | Steps | Ten Thousand | 10 000 steps on 10 / 50 / 200 / 500 days | ✅ |
| C1 | Cycling | Century | One ride of 50 / 100 / 160 / 200 km (outdoor) | ✅ |
| C2 | Cycling | Long Haul | 500 / 2000 / 5000 / 10 000 km | ✅ |
| C3 | Cycling, handcycling | Climber | 1000 / 8849 / 25 000 / 50 000 m of climb | ✅ |
| A1 | Wheelchair racing, handcycling | Road on Wheels | One push or ride of 5 / 10 / 21 / 42 km | ✅ |
| S1 | Swimming, para | Distance Swim | One swim of 1 / 1.9 / 3.8 / 5 km | ✅ |
| S2 | Swimming, para | Lane Miles | 25 / 100 / 250 / 500 km | ✅ |
| O1 | Rowing | Metres Club | 100 / 250 / 500 / 1000 km | ✅ |
| L1 | Strength | Bench | est. 1RM 40 / 60 / 100 / 140 kg | ✅ sets |
| L2 | Strength | Squat | 60 / 100 / 140 / 180 kg | ✅ |
| L3 | Strength | Deadlift | 80 / 140 / 200 / 250 kg | ✅ |
| L4 | Strength | The Total | 200 / 300 / 500 / 700 kg | ✅ hub |
| L5 | Strength, seated | Tonnage | 100 / 500 / 1000 / 2500 t of working sets | ✅ hub |
| L6 | Bodyweight | Pull-up Bar | 1 / 5 / 10 / 20 in a set | ✅ |
| L7 | Bodyweight | Push-up | 10 / 25 / 40 / 60 in a set | ✅ |
| L8 | Core | Hold the Line | Plank 1 / 2 / 3 / 5 min | ✅ |
| H1 | Hybrid | Both Worlds | The existing non-bodyweight combos (3 tiers) | ✅ hub |
| H2 | CrossFit, conditioning | Benchmarked | 1 / 3 / 6 / 10 benchmark results (Cindy, Helen, 2k row, burpees) | ✅ tests |
| B1 | BJJ, then judo and wrestling | Mat Hours | 10 / 50 / 250 / 1000 h | ✅ hub |
| B2 | BJJ | Rounds In | 100 / 500 / 1000 / 2500 rolls logged | ✅ |
| B3 | BJJ | Toolbox | 3 / 6 / 10 / 15 different submissions finished | ✅ |
| B4 | BJJ | Open Mat | 5 / 25 / 100 / 250 open mats | ✅ |
| K1 | BJJ, combat, hybrid | First Competition | A competition recorded | ✅ |
| K2 | BJJ | Podium | Bronze / silver / gold (3 tiers) | ✅ BJJ, 🟡 others (result is free text) |
| X1 | Multi-sport | Brick | 1 / 5 / 15 / 40 multi-sport sessions | ✅ `sessionGroupId` |
| X2 | Multi-sport | Explorer | 3 / 5 / 8 / 12 sports practised | ✅ |

**Worth having later, but the data is missing (🔴):**

| Sport | Trophy ideas | What would have to be logged |
| --- | --- | --- |
| Climbing | First send at each grade, flash, grade pyramid | Grade, style, sends (today: duration, effort, a label) |
| Tennis, padel | First win, 10 / 50 wins, win with a friend | Match result and partner |
| Football, rugby, basketball, volleyball, handball | Matches played, goals or points, clean sheet | Match or training flag, result, personal stats |
| Karate, judo, striking, wrestling | Competition podiums, sparring rounds | Structured placing (rounds is already a field) |
| Swimming | Open water first, stroke milestones | A reliable pool or open-water flag, stroke |
| Surfing, dance, boccia | Waves, performances, match results | New fields |
| Hybrid races | HYROX-style finish time tiers | Structured result time |

### 3.3 By app functionality

| ID | Feature | Name | Unlock rule and tiers | Data |
| --- | --- | --- | --- | --- |
| T1 | Assessments | Baseline Set | Finished the 10-minute baseline | ✅ XP entries tagged `baseline` |
| T2 | Assessments | Proof of Progress | A retest beats your earlier score 1 / 5 / 15 / 40 times | 🟡 |
| T3 | Assessments | No Blind Spots | Every core attribute measured | ✅ |
| T4 | Test duel | Duel Winner | Won 1 / 3 / 10 / 25 | ✅ rivalries with `test` |
| Q1 | Daily goals | Full Set | All daily goals on 1 / 10 / 50 / 150 days | ✅ |
| Q2 | Weekly goals | Stamp Card | Five-day week completed 4 / 12 / 26 / 52 times | ✅ |
| Q3 | Recovery | Rest Is Training | Weekly rest goal 4 / 12 / 26 / 52 times | ✅ |
| F1 | Friends | Good Company | 1 / 5 / 15 / 30 friends | ✅ |
| F2 | Workout tags | Training Partner | 1 / 10 / 50 / 150 accepted tagged sessions | ✅ |
| F3 | Kudos | Hype | Reactions given on 10 / 50 / 200 / 500 sessions | ✅ |
| G1 | Guilds | Banner Streak | Trained in a streak-keeping week 4 / 12 / 26 / 52 times | ✅ `GuildWeek` |
| G2 | Guild duels | Guild Victory | In a winning guild duel 1 / 5 / 15 | ✅ |
| G3 | Guild leagues | Bronze to Diamond (5 emblems) | Trained in a week spent in that league; also replaces the pill | ✅ |
| CO1 | Coaching | Checked In | 1 / 4 / 12 / 26 weekly check-ins | ✅ |
| CO2 | Coaching | Coached | 1 / 10 / 50 / 150 coach workouts completed | ✅ |
| LS1 | Sleep | Rested | Nights inside your band 7 / 30 / 100 / 365 | ✅ |
| LS2 | Hydration | Well Watered | Goal met on 7 / 30 / 100 / 365 days | ✅ |
| LS3 | Nutrition | Fuel Log | Meals logged on 7 / 30 / 100 / 365 days (never calories) | ✅ |
| LS4 | Recovery | Maintenance | 5 / 25 / 100 / 250 recovery sessions | ✅ |
| P1 | Routes | Local Regular | One saved route 5 / 20 / 50 times | ✅ `savedRouteId` |
| P2 | Games | Unaided | Sudoku with no hints 10 / 50 / 200 | ✅ |
| P3 | Clubs | Club Finisher | Organisation challenges finished 1 / 5 / 15 | ✅ |
| M1–M12 | Seasonal | Month medals | The monthly consistency goal completed that month; stays forever | ✅ `UserQuest.periodKey` |
| Y26 | Year in review | 2026 | Trained in 20 or more weeks of 2026 | ✅ |

**Extra tiers that need no new art** (they reuse the existing emblem or medal): records 25 / 50 / 100, quests 250 / 500, challenges 5 / 25, levels 50 / 75, mastery 20 h / 1000 h / 2500 h, and the seven ranks without an achievement (use the rank art).

**Deliberately skipped:** referrals (they are creator attribution, not user invites), progress photos, bodyweight, subscriptions, pause mode. "Rekindled" already covers comebacks.

## 4. What comparable apps reward

| App | What it rewards | Idea to take | Source |
| --- | --- | --- | --- |
| Strava | Segment crowns, top-10 trophies, personal top-3 medals, Local Legend (most attempts in 90 days) | Reward showing up on your own routes (P1), not only speed | [Achievements](https://support.strava.com/hc/en-us/articles/216917137) |
| Strava | Challenge finisher badges collected in a Trophy Case, four newest on the profile | Dated challenge medals worth collecting (P5) | [Trophy Case](https://support.strava.com/en-us/articles/15402068-the-strava-trophy-case) |
| Garmin Connect | Multi-level, repeatable and limited-time badges: two activities in a day, marathon, 60-day step goal, New Year start | Tiers and a few dated badges (2018 post, may be outdated) | [Garmin blog](https://www.garmin.com/en-US/blog/general/newbadges/) |
| Apple Fitness | First workout per type, records, 7-workout week, perfect week and month, monthly challenge, 100 to 1000 goal days, one-day events | "First {sport}", lifetime goal-day tiers, month medals | [Macworld](https://www.macworld.com/article/231140/how-to-get-all-of-the-apple-watch-activity-challenge-badges.html), [MacRumors](https://www.macrumors.com/2024/11/20/apple-watch-all-rings-closed-awards/) |
| Nike Run Club | Badges and trophies for personal bests, mileage and run streaks | Distance and time medals | [Nike Run Club](https://www.nike.com/NRC) |
| Hevy | Weekly streak, calendar, monthly and yearly reports with records; no badge list found | Weekly rather than daily consistency; a year medal | [Consistency](https://www.hevyapp.com/features/gym-consistency/) |
| Peloton | Class counts per discipline (1, 10, 25, 50, 75, 100, then every 50), streaks, events, monthly challenge | The per-sport practice ladder | [Milestones](https://www.onepeloton.com/blog/milestones) |
| Zwift | Distance, speed, power, route and climbing badges, social badges for giving kudos, some hidden | Kudos badge (F3), climbing totals, a few secret ones | [Zwift Insider](https://zwiftinsider.com/badges/) |
| Duolingo | Tiered awards, personal-best awards, monthly badges that exist only that month, leagues | Month medals, league emblems | [Duolingo blog](https://blog.duolingo.com/achievement-badges), [monthly badges (third party)](https://lingoly.io/duolingo-monthly-badge/) |
| MySwimPro | Distance and workout-count badges, including named crossings such as the English Channel | Name swim totals after real distances | [MySwimPro](https://blog.myswimpro.com/2019/07/01/achievement-unlocked-new-swimming-badges/) |
| US Masters Swimming | 50 / 100 / 250 / 500 miles in a year | Yearly swim distance | [Go the Distance](https://www.usms.org/gothedistance) |
| Concept2 | Million Meter Club, per machine | Metres club (O1) | [Concept2](https://www.concept2.com/blog/join-the-concept2-million-meter-club) |
| KAYA (climbing) | Flash, Solid and Limit grade badges, with milestone awards | Grade badges need grade logging first | [KAYA](https://kayaclimb.com/blog/kaya-badges-climbing-motivation-at-every-level) |
| BJJ trackers | Achievement badges, belt medallions, streaks with freezes, competition timeline; lifetime mat hours | Mat hours and competition medals | [Momentum](https://apps.apple.com/app/id6763167542), [MatTime](https://apps.apple.com/us/app/id6746372577) |
| CrossFit gyms | Yearly attendance clubs (for example 225 classes), monthly committed clubs | Yearly attendance medal | [Triangle CrossFit](https://trianglecrossfit.com/tcf-225-club), [Chalk It Pro](https://intercom.help/chalk-it-pro/en/articles/15878384-committed-club) |
| Playtomic (padel) | A 0–7 skill level more than badges | Needs match results | [Level system](https://playerhelp.playtomic.com/hc/en-gb/articles/43310980754193-How-the-Playtomic-level-system-works) |

**Limits of this research:** several lists are partial or vendor claims. The Hevy streak help page and the Rollbook store page did not load, and the Nike, Hevy, Duolingo-monthly, CrossFit and Playtomic rows rest on search summaries. Nothing was checked inside the apps themselves.

## 5. Art production plan

### 5.1 Credits

Balance on 2026-12-04: **257 credits**. No unlimited allowance is available on the account. I have assumed unused credits are lost when the subscription ends.

| Quote (no job submitted) | Credits per image |
| --- | --- |
| GPT Image 2.6, medium, 1k, transparent | 1.0 |
| **GPT Image 2.6, high, 1k, transparent** | **1.25** |
| GPT Image 2.6, high, 2k, transparent | 2.0 |
| GPT Image 2.6, xhigh, 1k, transparent | 2.0 |
| Nano Banana 2, 1k | 1.5 |
| Nano Banana Pro, 2k | 2.0 |
| Seedream 5.0 Pro, 2k, background removed | 2.5 |

Use **GPT Image 2.6 high**: it is what `ART_PIPELINE.md` requires for shipped art, and it outputs transparency directly. The quotes were without reference images; re-quote once references are attached.

### 5.2 Priority list

Budget assumes **1.5 attempts per finished image** at 1.25 credits.

| Priority | What | Finished | Attempts | Credits | Running total | Visible in the app after |
| --- | --- | --- | --- | --- | --- | --- |
| P0 | Style lock: 4 rim tests, 4 emblem tests (one of them a 4-up sheet at 2k) | — | 8 | ~10 | 10 | — |
| P1 | **Existing gaps:** 30 achievement medals, 11 challenge medals | 41 | 62 | 77.5 | 87.5 | Registering the files; an app update only |
| P2 | **Sport ladder:** 4 tier rims, 33 sport emblems | 37 | 56 | 70 | 157.5 | New rules (API, then app) |
| P3 | **Signature sport emblems** (section 3.2) | 35 | 53 | 66.25 | 223.75 | New rules |
| P4 | **Top feature emblems:** T1–T4, 5 guild leagues, F1–F3, CO1–CO2, Q1–Q3 | 17 | 26 | 32.5 | **256.25** | New rules (leagues: app only) |
| — | **Stop here with the current balance** | **130** | 205 | | | |
| P5 | Rest of the features: G1, G2, LS1–LS4, P1–P3 | 9 | 14 | 17.5 | 273.75 | New rules |
| P6 | 12 month medals and the 2026 medal | 13 | 20 | 25 | 298.75 | New rules |
| P7 | Re-render 15 profile and class badges in the medal style | 15 | 23 | 28.75 | 327.5 | App update |

**Possible saving:** four emblems in one 2048 px image (2 credits, about 0.5 each) and cropped apart. If the P0 sheet test matches single-image quality, everything through P7 fits in roughly 140–160 credits. This is untested; do not count on it.

Not proposed: video or animated celebrations (`ART_PIPELINE.md` limits motion to one Rive or Lottie file per moment type), more sport banners (complete), new rank art (consistent already).

### 5.3 Reuse at no cost

`rank_wayfarer`, `rank_cragsworn`, `rank_highwarden` use the existing rank art, and `wakened` uses the Trained Athlete badge. That is why P1 has 30 achievement medals rather than 34.

### 5.4 Seven days

| Day | Work |
| --- | --- |
| 1 (4 Dec) | Approve; P0; lock the style, rim design and the sheet question |
| 2 | P1 achievements |
| 3 | P1 challenges; clean, review at 48 px and 160 px |
| 4 | P2 rims and sport emblems |
| 5 | P3 signature emblems |
| 6 | P4; spend what is left on P5 |
| 7 (about 10 Dec) | Re-rolls only. **Download every original before the subscription ends** |

Wiring the art and rules into the app does not need Higgsfield and can happen after day 7.

### 5.5 Style direction

**One engraved enamel medallion family**, matching `streak_*`, `games_*`, `hard_logic` and `quick_reckoner`: a round metal frame, a dark slate enamel disc, one centred emblem in raised metal with a single accent colour, soft top light.

- Reads as a silhouette at 48 px: **one** main object, no scenery.
- Modern sport equipment, no medieval weapons or armour.
- No text, letters or numbers (the app is English and Portuguese).
- No real marks: no Olympic rings, event, federation or brand logos.
- Gender-neutral; avoid human faces. Wheelchair sports show the sports chair and equipment with the same weight and dynamism as the others.

| Tier | Rim | Detail |
| --- | --- | --- |
| Bronze | Warm brushed bronze | Plain double ring |
| Silver | Cool polished silver | Fine engraved ticks |
| Gold | Champagne gold | Laurel engraving |
| Platinum | Pale platinum with ice-blue enamel | Laurel and small set stones |

| Group | Accent colour |
| --- | --- |
| Road and endurance | Mint `#7FD6C2` |
| Water | Dusty blue `#6FA8F0` |
| Strength and conditioning | Warm gold `#C9A36B` |
| Combat | Violet `#A78BFA` |
| Team and racket | Ember `#F08A5D` |
| Features, social and lifestyle | Ivory and champagne |

### 5.6 Prompts

Attach `streak_30.webp` and `games_25.webp` as references. Settings: `gpt_image_2_6`, `quality: high`, `resolution: 1k`, `aspect_ratio: 1:1`, `background: transparent`.

**Base (starts every prompt)**

```
Premium game achievement medallion, engraved metal and enamel, sophisticated semi-painterly
rendering, crisp raised relief, soft light from above, restrained warm-neutral palette.
Match the rendering, material and finish of the reference medals; ignore their emblems.
Perfectly front-facing, centred, symmetrical frame. Transparent background, no drop shadow.
No text, letters, numbers, logos or watermark. Original design.
```

**Complete medal (P1, R1–R4, month medals)**

```
{BASE} A complete round medal: {RIM} frame around a dark slate enamel disc.
In the centre, one bold emblem: {SUBJECT}, in raised {METAL} with {ACCENT} enamel accents,
filling about 60% of the disc, readable as a silhouette at very small size.
```

**Tier rim (P2, 4 images)**

```
{BASE} Only an empty medal frame: {TIER RIM AND DETAIL}, around a perfectly plain dark slate
enamel disc with nothing in the centre. The frame occupies the outer 16% of the radius.
```

**Emblem layer (P2–P4)**

```
{BASE} Only the central emblem, no frame, no disc, no circle behind it: {SUBJECT}, as a raised
engraved ivory-silver relief with {ACCENT} enamel accents. One compact shape fitting inside a
circle, generous margin, thick readable forms, no thin floating details.
```

**4-up sheet (test)**

```
{BASE} Four separate emblems in a 2 by 2 grid with wide empty gaps, identical material, scale
and lighting: (1) {SUBJECT}, (2) {SUBJECT}, (3) {SUBJECT}, (4) {SUBJECT}. No frames, nothing
touching or crossing between cells.
```

### 5.7 Subjects

**P1, achievement medals (30)** — file `badges/achievements/<key>.webp`

| Key | Subject | Key | Subject |
| --- | --- | --- | --- |
| `first_step` | a single running-shoe print on a rising path | `ten_records` | ten radiating notches around a rising bolt |
| `fifty_ascents` | a mountain with a winding trail to the top | `ten_quests` | a checklist card with a tick seal |
| `four_weeks` | a crescent moon over a peak | `hundred_quests` | a laurel-wrapped tick seal with rays |
| `twelve_weeks` | a young branch with fresh leaves around a dial | `two_paths` | a trail forking into two |
| `fifty_two_weeks` | a sun at the centre of a ring of the seasons | `adept` | an hourglass over an open training journal |
| `level_10` | a rising star over three steps | `veteran` | a weathered hourglass in a laurel |
| `level_25` | a larger star over a spiral stair | `rekindled` | an ember relighting into a flame |
| `first_measure` | a measuring tape curled around a small star | `attuned` | five small element points joined, one lit |
| `three_measures` | a stopwatch with three lit markers | `exalted` | a crowned burst of light above a summit |
| `eight_measures` | an open ledger with a precision caliper | `banner` | a modern pennant on a pole |
| `established_three` | an anchor set in rock with three studs | `first_rivalry` | two relay batons crossed |
| `first_record` | a bolt breaking a finish tape | `rivalry_victor` | one baton raised above another with a laurel |
| `five_rivalries` | a whetstone ring with sparks and two batons | `first_challenge` | a finish flag on a peak |
| `first_stripe` | a martial-arts belt end with one white tape stripe | `belt_promotion` | a freshly tied belt knot |
| `belt_hundred_hours` | a belt knot encircling an hourglass | `belt_verified` | a belt knot with a verified tick seal |

Rim by difficulty: bronze for firsts, silver for mid goals, gold for legacy ones.

**P1, challenge medals (11)** — file `badges/challenges/<objective>.webp`; round medal with two short ribbon tails

| Objective | Subject | Objective | Subject |
| --- | --- | --- | --- |
| `distance_km` | a road running to the horizon with a marker | `habit_days` | a leaf sprouting from a ring of dots |
| `activity_minutes` | a stopwatch in motion | `sleep_regularity` | a moon aligned with a clock hand |
| `activity_count` | stacked finish flags | `assessment_completed` | a precision caliper and star |
| `active_days` | a sunrise over a calendar grid | `personal_record` | a trophy cup struck by a bolt |
| `rest_days` | a resting crescent moon on a cloud | `step_days` | two footprints in an arc |
| `challenge` (generic) | a laurel around a summit flag | | |

**P2, sport emblems (33)** — file `badges/sports/<family>.webp`

| Sport | Subject | Sport | Subject |
| --- | --- | --- | --- |
| Running | a winged running shoe | Volleyball | a volleyball above a net edge |
| Walking, hiking | a hiking boot before a peak | Handball | a hand gripping a handball mid-throw |
| Cycling | a road bike wheel with speed lines | Tennis | a racket and ball |
| Swimming | a swim cap and goggles over waves | Padel | a perforated padel paddle and ball |
| Rowing | two crossed oars over ripples | Climbing | a carabiner and climbing hold |
| Strength | a loaded barbell | Surfing | a surfboard on a curling wave |
| Conditioning | a kettlebell with a pulse line | Snow sports | crossed skis and a snowflake |
| CrossFit | a pull-up rig with gymnastic rings | Dance | a flowing ribbon forming a figure in motion |
| BJJ | a tied belt over folded gi lapels | Mobility, yoga | a balanced lotus line above stacked stones |
| Judo | a throwing circle of motion around a belt knot | Wheelchair racing | a racing wheelchair in profile |
| Wrestling | a wrestling singlet strap and headgear | Handcycling | a handcycle in profile |
| Karate | a taped hand in a knife-hand strike line | Para swimming | goggles over a wave with a start block |
| Striking | a boxing glove with an impact ring | Seated strength | a dumbbell pair above a training bench seat |
| Football | a football with a motion arc | Wheelchair basketball | a sports wheelchair wheel and basketball |
| Rugby | a rugby ball between posts | Wheelchair rugby | a guarded sports wheelchair wheel and round ball |
| Basketball | a basketball through a rim | Sitting volleyball | a volleyball above a low net |
| | | Boccia | boccia balls around the white target ball |

**P3, signature emblems (35)** — R1–R4 are complete medals (distance shown by more road and higher rank of metal, not numbers); the rest are emblem layers on the P2 rims.

| ID | Subject | ID | Subject |
| --- | --- | --- | --- |
| R1 | a short loop of road with one flag | L3 | a barbell lifted off a platform, bar bending |
| R2 | a longer double-loop road with two flags | L4 | three plates fused in a triangle |
| R3 | a road over two hills to a finish arch | L5 | a stack of weight plates as a mountain |
| R4 | a long road to a summit with a laurel | L6 | hands on a pull-up bar |
| R5 | an endless ribbon of road | L7 | a chevron of pressed hands over a floor line |
| R6 | a stopwatch with a wing | L8 | a taut horizontal bridge line over a stopwatch |
| R7 | a double-winged stopwatch | H1 | a barbell and running shoe interlocked |
| W1 | a walking staff and winding path | H2 | a whiteboard marker tick over a stopwatch |
| W2 | a steep peak with altitude rings | B1 | a mat square with an hourglass |
| W3 | a spiral of footprints | B2 | two circling arrows around a belt knot |
| C1 | a wheel inside a milestone stone | B3 | an open tool roll shaped as linked knots |
| C2 | a road and wheel to the horizon | B4 | an open door onto a mat |
| C3 | a switchback climb with a wheel | K1 | a bracket tree ending in a star |
| A1 | a sports wheel on an open road | K2 | a three-step podium with a laurel |
| S1 | a swimmer's arm arc over deep water | X1 | three interlocked links: wave, wheel, shoe |
| S2 | a lane rope spiralling into waves | X2 | a compass with sport points |
| O1 | an oar across a distance dial | | |
| L1 | a barbell above a flat bench | | |
| L2 | a barbell on a squat rack | | |

**P4, feature emblems (17)**

| ID | Subject | ID | Subject |
| --- | --- | --- | --- |
| T1 | a ruler and stopwatch forming a foundation block | CO1 | a notebook with a weekly tick |
| T2 | two rising bars with an arrow | CO2 | a coach whistle with a check |
| T3 | an eight-point radar star fully lit | Q1 | a full ring of lit segments |
| T4 | two stopwatches facing off | Q2 | a stamp card with five seals |
| F1 | a ring of linked carabiners | Q3 | a hammock under a crescent moon |
| F2 | two shoes side by side on a path | League bronze to diamond | one shield-pennant whose crest grows: peak, twin peaks, sun, star, cut gem; metal follows the league |
| F3 | two hands in a high five with sparks | | |

**Later:** P5 subjects follow the same pattern from section 3.3. Month medals: a seasonal object per month in one shared frame (January frost compass, February ember heart, March sprout, April rain ripple, May blossom, June long sun, July wave, August summit sun, September turning leaf, October harvest moon, November lantern, December evergreen star). The seasons are northern-hemisphere ones.

### 5.8 Acceptance and processing

1. Check each image at 48 px: the emblem must still be identifiable and distinct from its neighbours.
2. No text, real logos, extra frames on emblem layers, or cut edges.
3. Add round medals to `DISCS` and run `tools/clean-badges.py`; export WebP at 512 px (emblems 384 px).
4. Keep the 1024 px originals outside the bundle, and note the job IDs.
5. Register in `achievementArt.ts` (plus new maps for challenges, sports and tiers). Locked medals reuse the existing tint.

## 6. Suggested build order after the art

1. App only: register P1 art, show painted medals in `Celebration.tsx`, the achievement list and "next trophies", add the challenge art map and league emblems.
2. Engine and API: silent backfill, `sport` field and opt-in listing, practice ladder and the ✅ signature trophies, with `PROGRESSION.md`, pt-PT and a version bump.
3. App: layered medals and a per-sport trophy shelf in each sport hub.
4. Features (3.3), then month medals.
5. New logging: climbing grades first, then match results.

## 7. Production results (4 December 2026)

P0 to P4 were approved and generated first (**130 finished images**, 111.5 credits), then P5 to P7 (**37 more**, 42.25 credits). Total: **167 images for 153.75 credits** (balance 257 → 103.25; the estimate for P0–P7 was 327.5).

| Folder in `apps/mobile/assets/badges/` | Files | Format |
| --- | --- | --- |
| `achievements/<key>.webp` | 30 | complete medals, 512 px |
| `challenges/<objective>.webp` | 11 | complete medals with ribbons, 512 px |
| `tiers/rim_<tier>.webp` | 4 | empty rims, 512 px |
| `sports/<family>.webp` | 33 | emblem layers, 384 px |
| `signature/<ID>.webp` | 35 | R1–R4 complete medals (512 px), the rest emblem layers (384 px) |
| `features/<ID>.webp` | 12 | emblem layers, 384 px |
| `leagues/<tier>.webp` | 5 | shield crests, 384 px |
| `features/{G1,G2,LS1–LS4,P1–P3}.webp` | 9 | P5 emblem layers, 384 px |
| `months/month_01–12.webp`, `months/year_2026.webp` | 13 | complete medals, 512 px |
| `profile/<same name as today>.webp` | 15 | redrawn profile (silver rim) and class (gold rim) medals, 720 px. The current badges are untouched; Mind and Strategist were not redrawn |

- **File size:** WebP quality 80, alpha quality 70; the 167 files total about 5.5 MB (9.5 MB at the first export). They add to the app only once code loads them.
- **Layering:** scale an emblem to about 64% of the rim width and centre it.
- **Registered in the app (4 December):** `achievements/`, `challenges/` and `leagues/`. The rest is not registered yet, and nothing is committed. Section 6 is still the build order.
- **Originals** (1024 and 2048 px, including rejected tries), job IDs (`manifest.tsv`), review sheets (`review/`) and the export scripts (`build-badges.py` for P0–P4, about 10 minutes to run; `build-badges-p5-p7.py`) are in `art-originals/`. That folder is excluded from git on this Mac only, so **back it up**.
- **Sheets:** most emblem layers were generated four to an image at 2k, which looked as good as single images and cost about a quarter as much. This is why spend came in far under the estimate.
- **Changed from the subjects above:** F3 is a megaphone with sparks (the high five read as praying hands); L7 is push-up bars with a chevron; R2 is a two-lane loop (the first try looked like R5); boccia and wheelchair rugby were redone to drop football-style panels; Q2, Q3 and L7 were redone without a shield frame; the strength emblem is a diagonal barbell; LS1 is a moon on a pillow without a star and LS2 a glass of water.
- **Sport file names** are new slugs chosen here; map them to engine families when wiring.
- **Weaker at 48 px:** silver and platinum rims look alike; wheelchair racing and handcycling emblems are close to each other.

## Not verified

- The art was reviewed on contact sheets and composites on this Mac, not in the running app or on a device.
- The planning estimates in section 5 are kept as written; section 7 has what happened.
- Costs are quotes on 2026-12-04 without reference images. The 1.5 attempts figure is an estimate.
- The inventory comes from reading the code and built engine; the app and API were not run.
- Unused-credit expiry and the exact subscription end time were not checked.
