# API reference

Base path: `/api/v1`. JSON in and out. Every route needs `Authorization: Bearer <access token>` unless marked **public**. Routes marked **staff** need the `ADMIN` role.

`GET /catalog` returns the full rule set the server is running (attributes, disciplines, activity types, exercises, assessment tables, ranks, forms, classes, XP and power coefficients), so the definitions below are deliberately brief.

## Errors

```json
{ "statusCode": 422, "error": "UNPROCESSABLE_ENTITY", "message": "This activity could not be recorded.",
  "code": "activity_rejected", "issues": [{ "code": "speed_impossible", "severity": "error", "field": "distanceKm", "message": "…" }] }
```

| Status | Meaning |
| --- | --- |
| 400 | Malformed request (`issues` lists the fields) |
| 401 | Missing, invalid or expired token |
| 403 | Signed in, but not allowed |
| 404 | Not found — also returned for another athlete's private resource |
| 402 | A paid plan is needed: `{ code: "subscription_required", feature: "coach" \| "organisations", comingSoon? }` |
| 409 | Conflict (duplicate activity, already claimed, already a member…). Also `{ code: "pro_limit", feature: "pro", limit, max, message }` when a free account reaches a free limit or uses a Pro-only feature (see [Ascensis Pro](#ascensis-pro-and-billing)); 409 rather than 402 so older app builds just show the message |
| 422 | Well-formed but refused by the rules (`issues` explains) |
| 429 | Rate limited |
| 503 | A kill switch is off: `{ code: "FEATURE_DISABLED", feature, message }`. Temporary; retry later. |

Every response carries an `x-request-id` header (a well-formed incoming one is kept); a 500's body also includes `requestId`, so a support message can be matched to the log line and the Sentry event.

## Writes that change progression

`POST/PATCH/DELETE` on activities, assessments, milestones and quest claims return a `progress` object:

```json
{ "events": [{ "type": "level_up", "payload": { "from": 1, "to": 2 } }],
  "xp": { "before": 99, "after": 203, "gained": 104 },
  "level": { "level": 2, "xpIntoLevel": 103, "xpForNextLevel": 260, "progress": 0.39 },
  "power": { "before": 1609, "after": 2109 },
  "rank": { "before": "dormant", "after": "stirring" } }
```

Event types (`challenge_completed` carries `challengeId`, `title`, `xp` and `kind`, the objective kind that picks the medal): `level_up`, `rank_up`, `rank_revised`, `class_unlocked`, `evolution_available`, `evolved`, `achievement_unlocked`, `personal_record`, `quest_completed`, `quest_reward_revoked`, `challenge_completed`, `challenge_reward_revoked`, `collective_quest_completed`, `guild_level_up`, `rediscovery_started`, `rivalry_completed`, `activity_removed`, `assessment_removed`, `class_chosen`.

## Authentication

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | **public**. `{ email, password (≥ 10), displayName, utcOffsetMinutes?, timezone?, referralCode?, joinCreatorClub? }` → tokens + user. An unknown `referralCode` → 400 `REFERRAL_CODE_NOT_FOUND`. `joinCreatorClub: true` also joins that creator's club; it defaults to false (opt-in). New accounts must verify their email: until then every route except `/auth/session`, `/auth/resend-verification` and `DELETE /me` answers 403 `EMAIL_NOT_VERIFIED` (refresh the token after verifying). |
| POST | `/auth/login` | **public**. After 5 wrong passwords for an email from one IP within an hour, answers that IP 429 `LOGIN_THROTTLED` (with `Retry-After`) for 1, 5, then 15 minutes, even for the right password; after 50 from any IPs, answers everyone for 15 minutes. Same for emails with no account. |
| POST | `/auth/refresh` | **public**. `{ refreshToken }` → new pair. Tokens are single-use; reuse revokes the session family. Of simultaneous requests with one token, one succeeds and the rest get 401 without revoking. |
| POST | `/auth/logout` | **public**. `{ refreshToken }` |
| POST | `/auth/change-email` | `{ newEmail, currentPassword }` → `{ sent }`. Nothing changes until the new address confirms (link valid 1 h, single use). A verified old address is told, with a "this wasn't me" link. Confirming ends all sessions; the old address can undo for 72 h, which restores it, locks the password and mails a reset link, and meanwhile nobody else can take that address. Wrong password → 400 `CURRENT_PASSWORD_INCORRECT` (counts towards the sign-in pause); address in use → 409; more than 3 requests an hour → 429. A password change or reset voids a waiting request. |
| GET / DELETE | `/auth/change-email` | `{ newEmail }` waiting for confirmation (or null) / cancel it. |
| GET / POST | `/links/email-change/confirm`, `/links/email-change/undo` | **public** web pages behind the email links. GET only shows a button; POST makes the change. |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }`. Ends all sessions. Wrong current password → 400 `CURRENT_PASSWORD_INCORRECT`, counted towards the same pause as sign-in (429 `LOGIN_THROTTLED`) and the same warning email to the owner. |
| GET | `/auth/session` | Current user, `onboarded`, `hasCharacter`, `emailVerified`, `mustVerifyEmail` |

## Account

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/me` | Session, profile, disciplines |
| PATCH | `/me/profile` | `displayName, sex, birthYear, heightCm, bodyweightKg, utcOffsetMinutes, timezone, units, leaderboardVisible, publicActivitySummary, publicRecognition, publicRecords` |
| POST | `/me/onboarding` | Profile fields + `disciplines: [{ key, isPrimary, declaredYears }]` |
| PUT | `/me/disciplines` | Replace declared disciplines. Practised ones are kept unless named in the optional `remove: [key]` |
| GET | `/me/export` | Everything stored about the athlete, except secrets (tokens). Includes bodyweight, custom exercises, templates, photos, routes, records, notifications, connections (no tokens) and more |
| GET | `/me/event-photos` | Latest event-photo metadata for the signed-in athlete |
| DELETE | `/me` | `{ password }`. Permanent. |
| GET | `/me/referral` | `{ code, name, referredAt, canAdd, club }` — the creator code used, whether one can still be added, and that creator's club (`{ id, name, member }` or null) |
| POST | `/me/referral` | `{ code }`. Once per account, within 7 days of sign-up. 400 unknown code, 409 already set, 403 window closed. |
| POST | `/organisations/join` | `{ code, showOnLeaderboard? }` → join a creator's club. Any account, any time, any number of clubs. 404 when no active creator club uses the code, the creator blocked you, or the minor rule applies. Joining twice is harmless. Members of a creator club see only its organisers; organisers see everyone, with `founding` (signed up with the code). In the club's challenges, `standings` rows for members you can't see (not an organiser, not on the club leaderboard) carry `hidden: true` and a blank "Club member" card. A block between the creator and a member, from either side, removes the membership. A minor is removed from a club that hides from minors as soon as their birth year is saved. A creator club's `roster.csv` gives character names, never account names. |
| GET | `/organisations/:id` | Members: the organisation, plus `profile` (`bio`, `links`, `accentColor`, `photoUrl`), `memberCount`, `shownOnLeaderboard`, `pinnedPost`, and each challenge's `state`, `prize`, `target`, `myStatus`, `myProgress`. Creator clubs add `creator.clubUrl` (the share link). |
| PATCH | `/organisations/:id/profile` | Organisers: `{ bio? (≤280), links? { instagram?, tiktok?, youtube? (handles), website? (https) }, accentColor? }`. An empty link removes it. |
| PUT / DELETE | `/organisations/:id/photo` | Organisers: the club photo (`{ mimeType: image/jpeg, data }`), served publicly at `/organisation-photos/:id` |
| GET | `/organisations/:id/leaderboard` | Members: this UTC week's XP (since joining, guild rewards left out) of the members who opted in, top 25, ties share a place. `me` is where you are, or would be if you opted in. |
| PUT | `/organisations/:id/leaderboard` | `{ show }`: appear on the club leaderboard by character name, or not. Off until the member turns it on. |
| GET | `/organisations/:id/posts?before=` | Members: organisers' posts, pinned first, 20 per page, with `reactions` and `reacted` |
| POST | `/organisations/:id/posts` | Organisers: `{ body (≤1000), pinned?, notify? (default true) }`. One pinned post at a time. `notify` sends every member an `organisation` notification. 10 per hour. |
| PATCH / DELETE | `/organisations/:id/posts/:postId` | Organisers: `{ pinned }`, or delete |
| PUT / DELETE | `/organisations/:id/posts/:postId/reaction` | Members: a "fire" on a post, once each |
| GET | `/organisations/:id/insights` | Organisers, counts only: members, growth over 8 weeks, active this week, sessions in 30 days, leaderboard opt-ins, last 10 challenges with completion rate, average fires per post |
| POST | `/organisations/:id/templates` | Organisers: `{ title, description?, objective, rewardXp? (0–50), prize? (≤120, text only: the app never pays it out) }` |
| POST | `/organisations/:id/templates/:templateId/launch` | Organisers: `{ startsOn, durationDays (1–31) }`. Every member gets a `challenge` notification. Organisation challenges of a week or more remind unfinished participants 3 days before the end (scheduler, once). |

## Character

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/character` | `{ name, appearance?, universeKey? }`. Always starts human, level 1. |
| GET | `/character` | Character with form, rank, class, class affinities, evolution options |
| PATCH | `/character` | `name`, `appearance`, `title` (must be earned), `universeKey` |
| GET | `/character/titles` | Titles the character may wear |
| POST | `/character/class` | `{ classKey }` — must be unlocked |
| POST | `/character/evolve` | `{ raceKey }` — eligibility is re-checked on fresh data |
| GET | `/character/history` | Forms, ranks and classes ever held |

## Activities

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/activities` | `{ typeKey, startedAt, durationSec, utcOffsetMinutes?, metrics, notes?, force? }`. 422 if rejected, 409 `duplicate_activity` unless `force`. A live phone session may add `gps` (`received, accepted, rejectedAccuracy, rejectedJump, gaps, maxGapSec, gapM, trackingMode, liveDistanceM, routeDistanceM`); it is stored with the route as `ActivityRoute.gpsDiagnostics`, only when a `route` is sent, and is never returned. Ignored in batches. |
| GET | `/activities` | `from, to, typeKey, category, status, cursor, limit` |
| GET | `/activities/daily?days=7` | Per-day sessions, minutes and XP |
| GET | `/activities/:id` | With sets, derived evidence, records and XP entries |
| PATCH | `/activities/:id` | Manual activities fully; imported ones notes only |
| PUT | `/activities/:id/pitch` | `{ format: 5 \| 7 \| 11 \| null }`: players a side, football only (409 otherwise). Sets the drawn pitch; `metrics.pitchFormat`. Null goes back to the app's guess. |
| PUT | `/activities/:id/match` | `{ match: { result?, scoreFor?, scoreAgainst?, opponent?, sets? } \| null }` (`sets` is `[ours, theirs][]`, tennis, padel and volleyball; it decides the score): how a match went, for football, basketball, volleyball, rugby, handball, tennis, padel and the wheelchair variants. Allowed on imported sessions. The result follows from a full score; 400 for a result that cannot happen (a draw in a sport without draws, a result against the score), 409 for other sports. Display only. `metrics.hrSeries` (`[seconds, bpm][]`, at most 400 points) is accepted on health imports and returned with the activity. So is `metrics.heatmap` (`{ cellM, lat, lng, cells: [east, north, seconds][] }`, at most 400 cells; football and rugby), shown to its owner, and on `GET /players/:userId/activities/:activityId` (as `heatmap`, trimmed to the area of play) when the athlete shares route maps. A repeat import fills in `distanceKm`, `elevationGainM`, `heatmap`, `hrSeries`, splits and calories a session lacks, and never replaces one. |
| PATCH | `/me/profile` `publicMatchResults` | On by default for new accounts; existing ones keep their value. When on, accepted friends see `activity.match` (`{ result, scoreFor, scoreAgainst, sets? }`, never the opponent) on the athlete's sessions in the feed, on a friend's session page and in their recent activities. Needs `publicRecentActivities`. Guild feeds never show it. |
| GET | `/feed`, `/players/:userId`, `/players/:userId/activities/:activityId` | A WOD's score is `activity.wod` (`{ format, division, capped, extraReps, totalReps, loadKg, timeSec }`, never `scalingNote` or `blocks`). `activity.stats.rpe`, like heart rate, is null unless the viewer is the athlete. |
| PATCH | `/me/profile` `publicSessionDetails`, `sharingPromptPending` | `publicSessionDetails: false` shares only sport, date and duration (feed, session, profile, guild feed; no photos or routes). `GET /players/:userId/activities/:activityId?as=friend` on your own session applies the friend rules. A full session also returns `splits` (seconds per km) there, and `activity.stats.grade` (climbing). |
| GET | `/disciplines/:key/record` | `{ record }`: win/loss record of a match sport from the results on its sessions (`played, wins, draws, losses, winRate, scored{matches,for,against}, form` (last five, newest first)`, streak, withoutResult`); `record: null` for other disciplines or without sessions. |
| DELETE | `/activities/:id` | Soft-deletes and recalculates everything derived |

`metrics`: `distanceKm, avgHeartRate, maxHeartRate, rpe, elevationGainM, avgPowerW, caloriesKcal, splitsSecPerKm[], sets[{ exerciseKey, reps, weightKg, holdSec?, rpe?, restSec?, isWarmup? }], sleepQuality, meals[{ name, items[{ name, kcal?, proteinG?, carbsG?, fatG? }] }], waterMl, label, rounds, wod`. `wod` (`wod` and `crossfit` only; 400 elsewhere) is `{ format: for_time|amrap|emom|tabata|intervals|max_load|other, division?: rx_plus|rx|scaled, capped?, extraReps?, totalReps?, loadKg?, scalingNote? }`; the time is `durationSec` and full rounds are `rounds`. A PATCH without `wod` keeps it, `null` clears it. `caloriesKcal` is active energy measured by the recording device: shown to the athlete, never scored, not sent to friends. A health re-sync adds it (and splits) to sessions that lack them.

Fitness and sport activities can have one JPEG event photo. `POST /activities/:id/photos` accepts `{ mimeType: "image/jpeg", data: <base64>, caption? }`; `GET /activities/photos/:photoId` returns authenticated photo bytes for the owner or an accepted friend when the owner's event-photo sharing setting is enabled. `DELETE /activities/:id/photos/:photoId` removes it. Photos are resized on-device, stripped of EXIF metadata, and are never exposed through anonymous image URLs.

## Assessments and milestones

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/assessments` | `{ typeKey, rawValue, source?: 'standardized_test' \| 'self_reported', measuredAt?, bodyweightKg?, note? }`. The score is computed server-side. |
| GET | `/assessments` | `typeKey, limit` |
| GET | `/assessments/catalog` | Every type with the athlete's latest result |
| DELETE | `/assessments/:id` | Explicit results only |
| POST | `/milestones` | `{ disciplineKey, kind: belt \| competition \| certification \| event, key, label?, achievedAt, stripes?, federation?, details? }` |
| GET | `/milestones` | |
| DELETE | `/milestones/:id` | |

## Progression (read)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/progression` | Everything the dashboard needs: character, level, power, rank, potential, attributes, classes, evolutions, reassessment prompts, rediscovery, mastery |
| GET | `/progression/attributes/:key` | Current / peak / mastery, indicators, evidence (marked if used), history, ways to measure |
| GET | `/progression/power` | Full breakdown, history, rank ladder, potential |
| GET | `/progression/history` | Calculation runs with structured diffs |
| GET | `/progression/events?unseen=true` | Progression events |
| POST | `/progression/events/seen` | `{ ids[] }` |
| GET | `/progression/xp?days=14` | XP ledger and daily totals |
| GET | `/progression/records` | Personal bests and recently broken records |
| POST | `/progression/reassessments` | `{ attributeKey }` |
| DELETE | `/progression/reassessments/:key` | |

## Quests and achievements

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/quests` | `daily, gentle, weekly, monthly, milestones, events, collective`. `gentle` (new, 0 XP, completed automatically) holds today's gentle quest when cycle tracking offered one; older apps ignore it and never see it in `daily`. |
| POST | `/quests/:id/claim` | Pays a completed quest once |
| POST | `/quests/claim-all` | Pays every completed quest in one recalculation; 409 when nothing is ready |
| GET | `/me/profile-stats` | Profile tab: 12-week chart (top 3 sports), ~6-month calendar, 4-week body map, closest trophies, shared puzzle streaks. `body.muscles` gives working sets per muscle (12 muscles: a full set for each muscle an exercise mainly works, half for helpers). `body.sets` (4 regions) stays for older apps. |
| GET, POST | `/catalog/exercises/custom` | The athlete's custom exercises. POST `{ name, group, mode, muscles?, secondaryMuscles? }`: `muscles` is up to 4 main muscle keys (a full set each) and `secondaryMuscles` up to 8 helping ones (half a set each) for the body map; a muscle in both counts as main; with no main muscle, the group's muscles are used. |
| PATCH | `/catalog/exercises/custom/:id` | `{ name?, muscles?, secondaryMuscles? }`. The key never changes, so past sets follow the new muscles. |
| GET | `/players/:id/progress` | A friend's 12-week chart and calendar (404 for non-friends; `{shared:false}` when they hide their activity summary) |
| GET | `/disciplines/overview` | The Disciplines page in one call: `today, weekStart, active[], other[], recentProgression[≤5]`. Each entry: `discipline, name, pathName, isPrimary, isRemoved, removedAt, power, masteryHours, masteryTier, lastPracticedAt, sessionsThisWeek` (local Monday–Sunday), `attributes, hasBeltLadder, beltProgress, milestones, recentActivity[≤5], destination {kind: hub\|belt\|detail, key}`. `other` = removed or practised-but-not-enrolled. `recentProgression` = belt and other milestones plus specialization power changes of 25 or more, from the last 30 local days; `destination.kind` may also be `milestone`. Composed from existing data; stores nothing. |
| GET | `/me/report?period=YYYY-MM\|YYYY` | Month or year in review, with the previous period for comparison; defaults to last month |
| GET | `/me/invite` | The athlete's own invite link (`/i/<slug>`, made on first use) and a message in their language: `{ url, name, message, code, signedUp, taps }`. `code` is the slug in capitals (typed at sign-up); `signedUp` counts accounts that used it, `taps` people who opened the link; never who |
| GET | `/achievements` | All definitions with unlock dates |
| GET | `/me/stickers` | Earned sport stickers: `{ owned: string[], progress: { [id]: { current, target } }, pinned: string \| null }` for locked ones (days in the sport). Computed from days per sport and practice trophies; nothing stored. |
| PUT | `/me/stickers/pin` | `{ id: string \| null }`. Pins an owned sport sticker to the profile (403 if not earned), or takes it off. Player cards carry `pinnedSticker`; a recalculation unpins one the athlete no longer owns. |

## Social

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/players/search?q=` | By character name; hidden athletes and under-18s excluded |
| GET | `/players/:userId` | Public card, friendship, head-to-head and (for self/accepted friends) privacy-controlled journey summary, recognition, records and mutual-friend count |
| GET | `/players/:userId/stickers` | Sticker book (self, or a friend who shows recognition): `{ visible: true, owned, pinned }` or `{ visible: false }`; non-friends get 404. |
| GET | `/players/:userId/trophies` | Trophy room (self, or a friend who shows recognition): `badges`, `achievements` and finished `challenges`, each with `objective` and `progress` for its share card |
| GET / POST | `/friends`, `/friends/requests` | List; request `{ userId }` |
| POST | `/friends/requests/:id/accept` \| `decline` | Addressee only |
| DELETE | `/friends/:userId` | |
| GET / POST | `/guilds` | Directory: `q, focus, country, language, open, sort (lifetime \| active \| new)`; found `{ name, tag, description?, emblem?, isOpen?, focus?, country?, language? }` |
| GET | `/guilds/suggested` | Up to 5 open guilds matched to your disciplines, with a `reason` |
| GET | `/guilds/leagues` | `tier?`. This week's live table: XP per member (÷ max(5, members)), promotion and relegation counts |
| GET | `/guilds/mine` | Your guilds with this week's turnout, your week XP and pending join requests; `invites` waiting for your answer |
| GET | `/guilds/:id` | Profile, week (turnout, streak, days left, cheers left), league position, open duel, next session, members (week and lifetime XP, cheer state), scaled goals with your contribution, unlocks. Pinned note for all; chat link and invite code for members / managers |
| GET | `/guilds/:id/goal-options` | Leader. Every guild goal with its target scaled to the guild |
| PATCH | `/guilds/:id` | Leader: description, emblem, unlocked `frame`, `isOpen`, `focus`, `country`, `language`, `chatUrl` (https invite links from known chat apps), `organisationId` (a creator club you belong to), `goalKeys` (2; apply now if nobody has counted yet, else next Monday). Officers: `pinnedMessage` only |
| POST | `/guilds/:id/join` | `{ inviteCode? }` for closed guilds. Checks blocks, the minor rule, the 5-guild limit and the level-based member cap |
| POST / DELETE | `/guilds/:id/requests` | Ask to join a closed guild `{ message? }` / withdraw |
| GET | `/guilds/:id/requests` | Leader / officer |
| POST | `/guilds/:id/requests/:userId/accept` \| `decline` | Leader / officer |
| GET / POST | `/guilds/:id/invites` | Leader / officer. Your friends with a `status` (`available`, `invited`, `max_guilds`, `member`) / invite one `{ userId }` (friends only; blocks and the minor rule hide them; 25 waiting per guild). The friend gets a notification. Invites lapse after 14 days |
| DELETE | `/guilds/:id/invites/:userId` | Leader / officer. Withdraw an invite |
| POST | `/guilds/invites/:inviteId/accept` \| `decline` | The invitee. Accepting joins even a closed guild, with the same checks as `/join`; declining is silent (204). With an open invite, `/join` without the code and `POST /requests` also accept it (for app builds without the invite panel). Pending invites are in `/guilds/mine` (`invites`) and the guild detail (`myInvite`) |
| GET | `/guilds/:id/feed` | Members. Workouts from members who share with guilds (headline numbers only) and guild moments; `cursor` |
| POST | `/guilds/:id/members/:userId/cheer` | Members. One per recipient per guild per week, 3 sent per week; respects the recipient's opt-out |
| POST | `/guilds/:id/leave` (and legacy `/guilds/leave`) | Leadership passes on; an empty guild dissolves |
| DELETE | `/guilds/:id` | Disband the guild (leader only, 204). Members, events, duels, photo, history and guild challenges are all deleted; the last member leaving does the same |
| POST | `/guilds/:id/members/:userId/role` | Leader. `{ role }` |
| DELETE | `/guilds/:id/members/:userId` | Leader / officer |
| GET / POST | `/guilds/:id/duels` | Board `{ current, history, record }`; challenge `{ opponentId, durationDays: 7 \| 14 }` (leader / officer, both guilds ≥ 3 members, one open duel each) |
| GET | `/guilds/duels/:duelId` | |
| POST | `/guilds/duels/:duelId/accept` \| `decline` \| `cancel` | Opponent managers accept or decline (starts the next UTC day); challenger managers cancel |
| GET / POST | `/guilds/:id/events` | Group sessions `{ canCreate, bonusXp, upcoming, recent }`; plan `{ title, typeKey?, startsAt, durationMin, location?, note? }` (leader / officer) |
| PUT / DELETE | `/guilds/events/:eventId/rsvp` | Going / not going |
| DELETE | `/guilds/events/:eventId` | Cancel (creator, leader or officer) |

Weekly settlement runs in the scheduler 14 hours after each Monday 00:00 UTC: league moves (top / bottom 20% of ranked guilds), guild streaks (60% of members trained), finished duels, and an inbox note per member. Rewards (promotion, duel, group session) are ledger entries with `sourceType: guild`, paid and revoked during each athlete's own recalculation.
| GET | `/rivalries/metrics` | Available measures and limits |
| GET / POST | `/rivalries` | Board; challenge `{ opponentId, metric, disciplineKey?, durationDays (7–56), message? }` |
| GET | `/rivalries/:id` | Participants only. Test duels add `attempts`, `rivalAttemptsVisible` and `target { draw, lead }`; rival attempts need `shareValues`, friendship and no block. Across a block `daily` is empty and `message` null |
| POST | `/rivalries/:id/accept` \| `decline` \| `cancel` | Test duels: `shareValues: true` on both challenge and accept shares measured values; otherwise points only |
| GET / POST | `/challenges` | Board; create `{ scope: individual \| friends \| guild, title, description?, objective, durationDays (7–31), inviteUserIds? }` |
| GET | `/challenges/:id` | Standings, `myStatus`, `myProgress`, `myCompletedAt` (when you reached the goal; null before). Standings are the top 100 |
| POST | `/challenges/:id/join` \| `leave` | |
| GET | `/leaderboards` | `metric, universe?, discipline?, bracket?, ageBracket?, belt?, scope: realm \| friends \| guild, guildId?`. Returns the top 50 `entries`, `around` (you and two either side), an exact `total` (up to 20,000 rows), `me.next` (the athlete one place up and the gap), `me.movement` (places moved since your first view of the same board in an earlier week; not on the weekly board) and `weekEnds` on the weekly board. Your own positions are stored once a week per board (`LeaderboardSnapshot`) and included in the data export |
| GET | `/universes` | Realms with membership |
| GET | `/heroes` | Hero benchmarks compared with the athlete's attributes |
| GET | `/lore` | Codex; locked entries list title and requirements only |

## Cycle tracking

Opt-in, GDPR Art. 9 data. Everything except `GET/PUT /cycle/settings` and `DELETE /cycle` answers 403 `cycle_disabled` while the feature is off, and 403 `consent_outdated` when the consent version the athlete accepted is no longer valid. Days are calendar days (`YYYY-MM-DD`); "today" uses the profile's UTC offset. Writes reject future days and days more than 2 years back. Any write that changes protected days recalculates the athlete (`rest_days_updated`). Request paths are never logged or sent to Sentry for these routes (the route pattern is logged instead), and there is no analytics event.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/cycle/settings` | `{ enabled, context, remindersOn, consentAt, consentVersion, consent: { status: none\|current\|notice\|outdated, currentVersion } }` |
| PUT | `/cycle/settings` | `{ enabled?, consent?, consentVersion?, context?, remindersOn? }`. Turning on needs `consent: true` with the current version. A profile set to `male` cannot turn it on (403 `cycle_not_offered`); turning off and `DELETE /cycle` always work. Turning off keeps the data (use `DELETE /cycle` to wipe). `context`: `none, hormonal_contraception, pregnancy, perimenopause, other` (no estimate unless `none`). |
| POST | `/cycle/days/search` | `{ from, to }`: logged days in a range (at most 800 days). A POST so the dates are not in a URL, which proxies log. |
| PUT | `/cycle/day` | `{ date, flow?, symptoms?, note? }`; `flow` is `none, spotting, light, medium, heavy`; note up to 280 characters; `mood` is `happy, calm, tired, low, irritable, anxious` or null (left out keeps the day's mood). A body with nothing logged, mood included, deletes the day. Not in the future, at most 2 years back. |
| PUT | `/cycle/period` | `{ start, end?, flow? }` (`flow` light, medium or heavy; medium by default): logs every day of a period in one go, at most 14 days, not in the future, at most 2 years back. Days that already log a period flow keep it; the others, spotting-only days included, get the chosen flow; symptoms and notes are untouched. Without `end` only the start day is logged. Returns the days of the range. |
| POST | `/cycle/day/delete` | `{ date }`: removes one day and its timed entries, any past date. |
| PUT | `/cycle/entry` | `{ id?, date, time, flow?, mood?, symptoms?, note? }`: adds a timed entry inside a day (the hourly agenda), or edits one when `id` is given. `time` is wall-clock `HH:MM`, and on today not later than the athlete's current local time (`future_time`). At least one of flow, mood, symptoms or note; a flow on an entry counts toward the day's flow (the heaviest of the day's own and its entries' wins, so it can start a period); at most 40 entries a day; today or earlier, at most 2 years back. Symptoms in an entry make that day a symptom day. Returns the day. |
| POST | `/cycle/entry/delete` | `{ id }`: removes one entry (404 if it is not yours). Returns the day. |
| GET | `/cycle/days?from&to` | Legacy (dates in the URL), old app builds only. Same as `days/search`. |
| PUT | `/cycle/days/:date` | Legacy, old app builds only. `{ flow?, symptoms?, note? }`; `flow` is `none, spotting, light, medium, heavy`; note up to 280 characters. A body with nothing logged deletes the day. |
| DELETE | `/cycle/days/:date` | Legacy, old app builds only. Removes one day |
| PUT | `/cycle/check-in` | `{ choice: gentle\|rest\|none }` for today; `gentle` adds a 0 XP gentle quest |
| POST | `/cycle/gap-dismiss` | Hides the cycle-gap note until the next period |
| GET | `/cycle/summary` | `today, time (the athlete's local HH:MM), context, currentPeriod, estimate (windowStart, windowEnd, confidence: preliminary\|established\|irregular), periodsLogged, periodsToEstimate (periods still to log before an estimate; null when the context turns it off), overdueDays (days past the estimate window with no period logged, else null), cycleLengths, insight, gapNote, checkIn, consentNotice`. `gapNote` is always null unless `CYCLE_GAP_NOTE_ENABLED=true`. |
| DELETE | `/cycle` | Deletes all cycle data and settings, recalculates |

`GET /me/export` includes `cycle: { settings, days }`. Deleting the account deletes the cycle rows (cascade).

## Notifications

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/notifications?unread=true` | Inbox |
| POST | `/notifications/:id/read`, `/notifications/read-all` | |
| GET / PUT | `/notifications/preferences` | Per category: `inApp`, `push`. `reminder` (daily nudges) is on by default |
| POST / DELETE | `/notifications/push-token` | `{ token, platform }` |

## Health integrations

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/integrations/health` | Connections, recent syncs, imported counts |
| PUT | `/integrations/health/:provider` | `{ status, scopes? }` — `apple_health` or `health_connect` |
| POST | `/integrations/health/sync` | `{ provider, grantedScopes?, workouts[≤500], samples[≤500] }` → `{ summary, rejectedDetails }`. Idempotent on `externalId`. A workout may carry `route` (Google encoded polyline, ≤1500 points); it is stored once per session, also for sessions imported earlier. `GET /activities/:id` returns the full `route` to its owner; `GET /feed` items carry `route` with 200 m trimmed from each end, only when the athlete set `publicActivityRoutes` (default off). |
| DELETE | `/integrations/health/:provider?purge=true` | Disconnect; optionally remove imported data and recalculate |

## Ascensis Pro and billing

Everything below only bites while `PRO_ENFORCED=true`. While it's off, everyone counts as Pro (`source: "open"`), nothing is trimmed and `historyFloor` is `null`.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/me/entitlements` | `{ enforced, proEnforced, founderLifetimeUntil, freeLimits, features: { coach, organisations, pro } }`. Each feature: `active, source (store \| comp \| staff \| plan \| open), expiresAt`; `pro` adds `lifetime` (store row with no expiry) and `storeSubscription`. `freeLimits`: `historyDays 60, activeRivalries 2, activeChallengesCreated 1, guildsJoined 3, guildsCreated 1, savedRoutes 10, progressPhotos 10, practiceGamesPerDay 3` |
| POST | `/me/entitlements/refresh` | Re-reads RevenueCat after a purchase or restore |
| POST | `/billing/revenuecat/webhook` | RevenueCat events; `Authorization` must equal `REVENUECAT_WEBHOOK_SECRET` |
| POST / DELETE | `/admin/entitlements/comp`, `/admin/entitlements/comp/:userId/:feature` | Free grants (`features` may include `pro`), admins only |
| GET | `/activities/export.csv` | Pro. Every session as CSV: `{ filename, mimeType, content }`. Cells starting with `= + - @` are neutralised |
| GET | `/activities/:id/route.gpx` | Pro, own sessions only (404 without a route). GPX 1.1 track, positions only |

Pro is active with an own `pro` row (store or comp), or an active Coach or Organisations plan of the user's own (`source: "plan"`); organisation members never get Pro from the owner's plan.

**Free limits** (409 `pro_limit` with `limit` set): opening a 3rd rivalry (create or accept), a 2nd running challenge you created, founding a 2nd guild, joining a 4th, saving an 11th route, uploading an 11th progress photo, recording a 4th practice game on one local day (`GET /games` returns `practice: { today, limit }`).

**Pro-only features** (409 `pro_limit`, `limit` = feature, `max` 0): `stickers` (`PUT /me/stickers/pin` with an id; unpinning stays free), `leaderboardFilters` (`/leaderboards` with a universe, discipline, belt, another bracket or an age group other than `u18`), `export`.

**History window** (free accounts see the last 60 days, UTC; responses add `historyFloor: "YYYY-MM-DD"`, `null` with Pro): `/activities`, `/progression/history`, `/progression/events` (not with `unseen`), `/progression/xp`, `/progression/records` (`recent`), `/progression/attributes/:key` and `/progression/power` history, `/bodyweight`, `/character/history` (keeps what is still current). `/me/report` refuses a year, or a month ending before the floor, with `limit: "historyDays"`.

**Trimmed for free accounts**: `GET /progression` returns classes other than the current, unlocked and closest locked one with `drivers: []`, no `requirement`, and `locked: "pro", measured, unlockAffinity`; `evolutionPath` holds only profiles reachable now.

## Staff

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/quests` | |
| PUT | `/admin/quests/:key`, `/admin/lore/:key`, `/admin/heroes/:key`, `/admin/universes/:key` | Upsert content. Quests must pass the safety guardrails. |
| DELETE | `/admin/:kind/:key` | Retire (soft) |
| POST | `/admin/challenges` | Create a community-wide challenge |
| POST | `/admin/assessments/:id/verify` | Mark a result as third-party verified |
| POST | `/admin/assessments/:id/review`, `/admin/activities/:id/review` | `{ decision: accept \| reject }` for flagged data |
| POST | `/admin/milestones/:id/verify` | |
| GET | `/admin/creators` | Every creator with their totals (sign-ups, verified, set up, active, paid ever, paying now, deleted, weekly). Deleted accounts keep counting. |
| POST | `/admin/creators` | `{ code, name }` → creator + `storeLink` + `reportUrl` (shown once) |
| PATCH | `/admin/creators/:id` | `{ name?, active? }`. Inactive codes are refused for new sign-ups; past ones still count. |
| POST | `/admin/creators/:id/report-link` | New `reportUrl`; the old link stops working |
| GET | `/admin/features` | Every kill switch with its state and default message |
| PUT | `/admin/features/:key` | `{ enabled, message? }`. Keys: `maintenance`, `read_only`, `registration`, `quest_claims`, `leaderboards`, `guilds`, `rivalries`, `challenges`, `games`, `imports`, `health_sync`, `coach`, `organisations`, `photo_uploads`. Takes effect within 15 s. Staff accounts, public routes and `/auth/*` are never blocked. |
| DELETE | `/organisations/:id` | Owner only: deletes the organisation for good (members, posts, invitations, templates, photo). Challenges it launched stay, detached. 403 for other members, 404 otherwise. |
| GET | `/staff/organisations?q=` | Staff: every organisation with owner email and counts |
| DELETE | `/staff/organisations/:id` | Staff: delete any organisation |
| POST | `/admin/creators/:id/club` | `{ userId, name? }` → the creator's club (`kind: creator`), owned by that account, with the Organisations plan given free. One per creator. 409 when the account's email is not verified. |

## Public

`GET /health` (process is up), `GET /ready` (database answers within 3 s, plus whether the scheduler ticked in the last 35 minutes; 503 when the database is down), `GET /catalog`, `GET /r/:code` (a creator's store link: phones are redirected to their store with the creator's campaign tag, other devices get a page; taps are counted), `GET /creators/codes/:code` (`{ valid, code, name, club }`; `club` has `id`, `name`, `bio`, `photoUrl`, `accentColor`, `members`), `GET /i/:slug` (an athlete's personal invite link: phones go to their store, other devices get a page saying who invited them; an unknown slug gets the plain store page, and the page shows the invite code; taps by people, not link previews, are counted), `GET /g/:tag` (a guild's share page: names the guild and says to search its tag under Social → Guilds; the guild detail's `shareUrl` points here; taps are counted), `GET /c/:code` (a creator club's share link: a page that opens `<scheme>://join?code=…` in the app, with store buttons and the code for people without it; taps count like `/r/:code`), `GET /organisation-photos/:id`, `GET /creators/report/:token` (a creator's private HTML report: totals only, never who), `GET /app/version?platform=ios|android` (`{ platform, latest, minimumSupported, storeUrl }` from `APP_LATEST_VERSION_*` / `APP_MIN_VERSION_*`; the app shows a dismissible update card below `latest` and blocks below `minimumSupported`; any null means no prompt; `latestBuild` is `{ version, buildNumber }` of the newest uploaded test build already installable, and the app offers it to older build numbers), `POST /app/releases` (not public in practice: needs `Authorization: Bearer <RELEASE_TOKEN>`, 404 when that env var is unset; body `{ platform, version, buildNumber, easBuildId?, delayMinutes? }`; records an uploaded build, offered from 30 minutes later on iOS and at once on Android; the same `easBuildId` twice changes nothing).

## CrossFit sets and WOD board

`metrics.sets[]` also takes `distanceM`, `calories`, `style`, `tempo`, `percent1rm`, `heightCm` and `complex` (all optional). `metrics.wod` also takes `timeSec` and `blocks[]`. The server writes the movements as sets with `fromWod: true`; clients do not send these back.

`GET /organisations/:id/wod-board` returns `{ shown, boards: [{ key, category, label, unit, better, entries: [{ position, value, isMe, player }] }] }` for members. `PUT /organisations/:id/wod-board` with `{ show }` shares or stops sharing the caller's benchmark bests. There is one board per benchmark, division, format and `category` (the member's `sex`: `female`, `male`, `unspecified`).
