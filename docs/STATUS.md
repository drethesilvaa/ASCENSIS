# Status

## 2026-12-16 — Ascensis Pro: harden concurrent limits and webhook input

- Count-based Pro limits now use transaction-scoped PostgreSQL advisory locks across challenge creation, rivalry creation/acceptance, guild creation/joining, route saves and progress-photo uploads, preventing concurrent requests from overshooting caps.
- RevenueCat webhook events now pass through a bounded Zod schema before processing.
- Verified: API typecheck, all API tests (90), and `git diff --check`. Not verified: multi-instance load testing against production PostgreSQL.

## 2026-12-16 — Ascensis Pro: close history and sticker read gates

- API: the private sticker book now requires Pro while friends can still view shared sticker books; direct session reads (`GET /activities/:id`, `/activities/last` and classification review) respect the free history floor; `/me/profile-stats` no longer returns pre-floor calendar/chart data.
- Added regression coverage for the sticker read gate, direct old-session access and the profile history floor.
- Verified: API typecheck and all API tests (90). Not verified: a device or real store purchase.

## 2026-12-16 — Ascensis Pro: docs and legal texts

- Terms of use (EN `terms.controller.ts`, PT `terms.pt.ts`), updated 16 December 2026: section 3 is now "Price, Ascensis Pro and refunds": free download, Pro monthly/yearly auto-renewing and Lifetime one-time, trial, cancelling, what happens when Pro ends, Lifetime doesn't cancel a running subscription, refunds, EU withdrawal. Section 4: Coach and Organisations on the same terms, Coach includes Pro, Organisations gives Pro to the owner only. The liability cap no longer mentions paying for the app.
- Privacy policy (EN and PT): RevenueCat added as a processor; Apple and Google now say "in-app purchases".
- `docs/API.md`: 402 and `pro_limit` in Errors, and a new "Ascensis Pro and billing" section (entitlements, exports, free limits, Pro-only features, the 60-day window, the trimmed progression data).
- `docs/BILLING.md`: the model table (free app, Pro, Lifetime, Coach, Organisations with prices), net-per-year maths, creator counting and commission as a share of first-year revenue.
- Verified: API typecheck. Not verified: the rendered `/terms` and `/privacy` pages; a lawyer has not reviewed the new text.
- Note: the terms change goes live with the next API deploy, before Pro is on sale. Fine while only testers use the app; deploy it no later than the launch.

## 2026-12-16 — Ascensis Pro: class and evolution gating moved into the API

While `PRO_ENFORCED` is on, a free account's data is now trimmed on the server, not only hidden in the app:
- `GET /progression`: classes other than your current one, unlocked ones and the closest locked one come with no `drivers` and no `requirement`, flagged `locked: 'pro'` (additive). `evolutionPath` holds only the profiles reachable now.
- `GET /character/history`: what's still current (latest profile, current class, ranks held) plus the last 60 days; adds `historyFloor`.
- Helpers in `billing/pro-trim.ts`, unit spec `pro-trim.spec.ts`; a new case in `pro-limits.e2e-spec.ts`. The app also respects `locked: 'pro'`.
- Still readable by anyone: the profile and class definitions shipped in the engine (game rules, not account data).
- Verified: typecheck, lint (0 errors), API unit tests (90), full e2e (61 files, 473 tests), mobile tests (199). On web in pt-PT against a local API with Pro on: as free, a locked class offers Pro while the next class opens with its path; Evolution shows the free sections and the Pro card. As Pro (comp grant): no prompts, "Mais à frente" shows, the sticker book opens, and the CSV export downloads (200).
- Not verified: CSV/GPX on a phone, a real store purchase, haptics. Fixed the same day: locked classes also carry `measured` and `unlockAffinity`, so the row shows a "Pro" pill and the true score or "Not measured yet".

## 2026-12-16 — Ascensis Pro: stickers, review, charts, classes, evolution, leaderboard filters, exports

All of it applies only while `PRO_ENFORCED` is on.
- **Stickers are Pro.** The sticker book is a locked card, pinning a sticker answers `pro_limit` (`stickers`; taking a pin off stays allowed), and the share card's "Sticker" format offers Pro. Still free: earning stickers (they appear with Pro), a pin set earlier, friends' sticker books and pins, reaction stickers on kudos, and the story and post share cards.
- **Review:** free accounts no longer see the "Year" button, and the previous-period arrow stops at the last month inside the 60-day window. The "last 60 days" notice is shown there too.
- **Attribute and power charts:** the API cuts both to the last 60 days for free accounts (`historyFloor` added) and the screens show the notice. With Pro the full history returns.
- **Classes:** your class, the next one and classes you've unlocked open as before. Opening any other class's full path offers Pro. Taking an unlocked class stays free. App only: the class data still comes with the overview.
- **Evolution:** where you are, "You qualify" and "Your next steps" stay free (evolving is progression). The profile tree, "Further along", "Behind you" and the profile history are behind a Pro card. App only.
- **Leaderboard filters:** friends, guild and the global board in your own bracket stay free. Realm, sport (and so sport boards), belt, another bracket or an age group answer `pro_limit` (`leaderboardFilters`), and the Filters button offers Pro. The under-18 board stays free for minors.
- **Exports (new):** `GET /activities/export.csv` (every session) and `GET /activities/:id/route.gpx` (your own route, positions only, no times), Pro only (`export`). They return `{ filename, mimeType, content }`. Buttons: "Export sessions (CSV)" on Activity history and "Export route (GPX)" on your own session's route, saved on web and shared as a file on phones. CSV cells starting with = + - @ are neutralised. The GDPR data export stays free.
- Refusals for Pro-only features have the title "Part of Ascensis Pro" in the app; count limits keep "Free limit reached". EN and pt-PT.
- Verified: API typecheck, lint, unit tests (87, new `export-files.spec.ts`), full e2e (61 files, 472 tests; new cases in `pro-limits.e2e-spec.ts`). Mobile typecheck, lint, tests (199). On web in pt-PT against a local API with Pro on: Stickers shows the Pro card, Review has only "Mês", Filters on Leaderboards offers Pro, Activity history shows "Exportar sessões (CSV) · Pro".
- Not verified: the CSV or GPX file on a phone (share sheet, opening in another app), classes and evolution on screen, a Pro account on screen, a device. Not done: Pro themes, frames and titles (which ones isn't decided).

## 2026-12-16 — iPhone Duo outer screen: hero headers clear the status bubble

- On Home and the session, activity and rivalry headers, the right-hand buttons now sit beside the Duo's corner status bubble instead of under it, and Home no longer has a blank band above its photo. The wordmark on Home centres between the buttons there. App only (`useHeaderEndPadding` in `src/lib/screenInsets.ts`); no change where nothing overlaps the header row.
- Verified: typecheck, lint, mobile tests; in the simulator against a local API, English: Home, a run (with XP badge and share) and a rivalry on iPhone Duo closed and on iPhone 17; on Duo open, upright: Home and the run; open, sideways: all three. The closed activity and rivalry and the sideways checks ran before the last tightening of the overlap rule (now covered by a unit test; Home was rechecked closed and upright after it).
- Not verified: the live recording screen (same header component), pt-PT, dark mode, a device, Android (the new code returns the old padding there).
- Seen, not fixed: after folding or rotating with a screen open, the fade over the header photo can keep its old size until the screen reloads.

## 2026-12-16 — Ascensis Pro: warning before a practice game over the free limit

- API: `GET /games` adds `practice: { today, limit }` (limit null with Pro or while Pro isn't on sale).
- App: the games hub shows "{left} of {limit} free practice games left today" under each game. Starting a practice game from the hub, or "Next puzzle" / "New puzzle" / the next sprint, at the limit offers Pro instead of dealing a game (`lib/practiceLimit.ts`). A game already in progress can still be resumed. Practice games sent or queued offline count at once, so offline play is held to the limit too. EN and pt-PT.
- Verified: API typecheck, lint, pro-limits and games e2e (13). Mobile typecheck, lint, tests (199). On web in pt-PT against a local API with Pro on, after 3 practice games: the hub shows "Restam 0 de 3", and tapping Easy Math Sprint shows the "Limite gratuito atingido" prompt and doesn't open the game.
- Not verified: a device (native dialog), offline play. Known: a game resumed after the limit was reached (started earlier, saved) is still refused on upload; and a link straight to `/games/math?level=…` skips the check (the server still refuses).

## 2026-12-16 — Ascensis Pro: free limits applied (only while PRO_ENFORCED is on)

- API (`EntitlementsService.assertFreeLimit` / `historyWindow`, `FREE_LIMITS`): free accounts get 2 open rivalries (test duels don't count), 1 running challenge of their own, 3 guilds joined and 1 led, 10 saved routes (re-saving one you have is fine), 10 progress photos, 3 practice games a day (the daily is always free). Refusals are 409 `{ code: 'pro_limit', feature: 'pro', limit, max, message }`: 409, not 402, so older app builds just show the message. Coach and Organisations payers count as Pro.
- History: free accounts see the last 60 days (UTC days) of sessions (`GET /activities`), calculation history, the progress log (events, XP), dated PRs (current bests stay free) and body weight. These responses add `historyFloor` (null with Pro). Yearly reviews and months before the window answer `pro_limit` (`historyDays`). Nothing is deleted. Unseen celebration events are never cut.
- App: any `pro_limit` (query or mutation) offers "Get Pro" in a dialog (`lib/proLimit.ts`), and the 5 history screens show a "last 60 days" notice with "See Pro" (`ProHistoryNotice`). EN and pt-PT.
- Verified: API typecheck, lint, unit tests, full e2e (61 files, 468 tests, new `pro-limits.e2e-spec.ts`). Mobile typecheck, lint, tests (199). On web in pt-PT against a local API with Pro on: the notice on Activity history.
- Not verified: the "Get Pro" dialog on screen (web uses the browser's confirm), a device. Not built yet: Pro themes, frames, titles and sticker packs (which ones are Pro isn't defined); the other screens from the audit (attribute, power, class and evolution depth, leaderboard filters, CSV/GPX export). Known: the report screen doesn't hide yearly periods for free users, it offers Pro when one is opened.

## 2026-12-16 — Ascensis Pro and Lifetime: app paywall (shown only once PRO_ENFORCED is on)

- New `/pro` screen (`components/billing/ProPaywall.tsx`): value, Yearly (highlighted, savings and smaller ≈ per-month line), Monthly and Lifetime cards. Every price is the store's `priceString`. "Founder's" badge and note while `founderLifetimeUntil` is set. "Owned · Lifetime" disables buying again. Warning before Lifetime when a store Pro subscription is running, and a reminder to cancel it after purchase. Restore purchases, Manage subscription, renewal terms, Terms (EULA) and Privacy links.
- Trial text only when the person can get it: iOS asks the store for intro eligibility (unknown counts as not eligible), Android shows the free phase Google offers. `plansFor` also returns the offering's Lifetime package.
- `useHasPro`, `useProOnSale`, `ProGate` (a locked card that opens the paywall) and `ProCard`. Settings shows "Ascensis Pro" and Plans while Pro is on sale, and Plans shows the Pro card. Coach and Organisations stay hidden until `BILLING_ENFORCED`.
- Strings in EN and pt-PT (`locales/pro.ts`; "ranks" as the game says it). Haptics: `tick` on choosing a plan, `saved` on purchase or restore.
- Verified: mobile typecheck, lint, tests (198). On web against a local API with `PRO_ENFORCED=true`: `/pro` in EN and pt-PT, Settings entry, Plans with only the Pro card. On web the store isn't available, so the paywall shows "Pro isn't available right now" instead of plan cards.
- Not verified: plan cards, purchase, restore, trial eligibility, Lifetime owned and subscription warning (need a device with sandbox store products). Haptics not verified (web). No screen is gated with `ProGate` yet, and the API applies no free limit yet. Plans and Settings labels outside the Pro strings are still English-only, as before.

## 2026-12-16 — Ascensis Pro and Lifetime: API foundation (off by default)

- Plan, free/Pro audit of every screen and paywall copy (EN and pt-PT): `docs/plan/pro-and-lifetime.md`. Decided: €3.99 / €29.99, Founder's Lifetime €49.99 → €79.99, 60 days of free history, Coach and Organisations plans include Pro for the payer, testers get a 1-year comp.
- API: `PaidFeature` `pro` (additive migration `20261216220000_pro_feature`), env `PRO_ENFORCED` (default off: everyone is Pro) and `LIFETIME_FOUNDER_UNTIL`. `GET /me/entitlements` adds `features.pro` (with `lifetime` and `storeSubscription`), `proEnforced`, `founderLifetimeUntil` and `freeLimits`. Staff can comp `pro`, and the subscriptions report counts it. `@RequiresFeature('pro')` answers 402 "needs Ascensis Pro".
- Verified: API typecheck, lint, unit tests, billing and referrals e2e (new: Pro open while off, subscription and expiry, Lifetime beats an ended subscription and a comp, Pro included in Coach and Organisations but not for members, founder date).
- Not done: no endpoint applies the free limits yet; app (types, paywall, gating); store and RevenueCat products; `docs/API.md` has no entitlements section to update. Not run: the full e2e suite.

## 2026-12-16 — Release: iOS 43 on TestFlight; Android 44 built, blocked by Play's health declaration

Built locally from `618b3e1` (clean worktree `~/.ascensis-release`). Production API checked (engine 1.11.1, ready).
- iOS build 43 (includes the Apple Watch app): accepted by App Store Connect. Builds 41 (`c8b4200`) and 42 (`feceb9f`) were also accepted and are superseded; use 43.
- Android versionCode 44: built, **not on Google Play**. Play refused 42 and 43 with HTTP 403 "You must complete the health declaration". In Play Console, App content, Health apps: add Elevation gained (`READ_ELEVATION_GAINED`), then upload `~/.ascensis-release/build-out/reality-1216c.aab` to closed testing (alpha).
- Wear OS: no new artifact (no change under `apps/mobile/wear` or `plugins` since 1000041).
- Testers not told (`POST /app/releases` not sent). Nothing promoted to production or sent to App Review.
- Verified: the three iOS uploads were accepted. Not verified: Apple's processing of 43, anything on a phone or watch, the Android release.

## 2026-12-16 — Under-18s hidden from people search

- `GET /players/search` leaves out athletes under 18 (by birth year; no birth year counts as an adult). API only, so installed apps get it on deploy. Privacy policy (EN and PT) says so again.
- Verified: typecheck, API unit tests, API e2e. Not verified: on screen.

## 2026-12-16 — Privacy policy corrected: health writes, background location

- Policy, support and account-deletion pages and the in-app health texts (EN and PT) now say that watch workouts are written to Apple Health / Health Connect, and that a live outdoor session records location with the screen locked. Hosting provider corrected to Hetzner. Also added opt-in PostHog analytics, account ID and speed samples in crash reports, and removed the claim that under-18s are hidden from people search (the code does not do that).
- Verified: typecheck, lint (no errors), engine, API and mobile unit tests, account-deletion e2e. Not verified: the pages or app screens viewed, a phone or watch. Not checked: whether Cloudflare R2 (photos, backups) is on in production; if so, add it to the providers.

## 2026-12-16 — Plans hidden while not on sale (App Store)

- While `BILLING_ENFORCED` is off the app shows no Plans entry, price or “coming soon”: Settings, `/plans` (redirects), Coaching, Organisations and the paywall. App only; no API change.
- Verified: typecheck, lint (no errors), mobile (196) and engine (496) tests; on web against a local API, English: Settings, `/plans`, Coaching, Organisations, New organisation. Not verified: pt-PT on screen, an account with free access, billing on, a device.

## 2026-12-16 — Feed and profile cards: speed and pace no longer cut off

- Cards label cycling speed “Speed”, and put a long unit (“/100 m”) under its number.
- Verified on Expo web at 375 px in pt-PT: ride, swim and row cards. Not verified: a device.

## 2026-12-16 — Friend views: follow-up checks (engine 1.11.1)

- Your own session page now shows the climbing grade. Privacy policy (EN and PT) mentions splits, set scores and grade. Engine version 1.11.1 (new log field, no scoring change).
- Verified on Expo web in pt-PT: set scores typed on the log form and saved from the match card; a grade saved by editing a session; WOD score on a friend’s profile card; typed title in the photo viewer. Set scores and grade confirmed in the local database.
- Not verified: the duration wheel could not be driven in the web test browser (not investigated), a device, haptics.

## 2026-12-16 — Friend views: results first, set scores, splits, climbing grade

- The friend session page shows the WOD score, result, climbing grade and duration in compact cards instead of the large ring; a WOD drops the “Sets” tile and one-set rows no longer repeat their total.
- Tennis, padel and volleyball take optional set scores (“6-4, 3-6, 7-5”), which fill in the sets won. Friends see them with the result. Older app builds saving the same score keep them.
- Friends who get the full session see kilometre splits.
- Climbing has an optional “hardest grade”.
- API changes are additive (`metrics.match.sets`, `metrics.grade`, `splits` on the player session); no migration. Route maps need nothing: phones already draw them on a map, only web shows the bare line.
- Verified: typecheck, lint (no errors), unit tests (engine 496, API 85, mobile 196), API e2e 456; on Expo web in pt-PT: tennis, CrossFit, climbing, run splits, the climbing and padel log fields.
- Not verified: typing and saving sets or a grade in the form, the own-session match card, a device.

## 2026-12-16: WOD movements count as training (engine 1.11.0)

- Benchmark and builder movements are stored as sets (`fromWod`): volume, muscles, tonnage, share image and friends' view. No max, record or assessment from them.
- "Sets won't count twice": a movement also logged by hand is skipped, and an older app echoing the sets back does not duplicate them.
- A coach's "rounds" workout now logs every round (capped at 30 movements).
- Additive migration `20261216210000_wod_sets`: deploy the API first.
- Verified: typecheck, lint (no errors), engine (496), API unit (85), mobile (195) and API e2e (455) tests.
- Not verified: the app screens, a phone or watch. "Repeat last session" now copies the WOD (name, format, Rx/scaled, movements), not the result. Seen on Expo web (English, local API): repeating a Fran, logging it, its movements and volume on the share card, no record without a WOD time, and the club board split into women and men. Not seen: a held score, pt-PT, a phone or watch.

## 2026-12-16 — Friend views: long times, typed titles, WOD score

- The session summary no longer cuts off times over an hour or breaks “Velocidade média” (labelled “Velocidade” there).
- A title someone typed (“Boulder V4 session”) is shown as written instead of translated, on the session page, the feed card and the photo viewer.
- Feed and profile cards show a WOD’s score (“AMRAP · Rx · 12 + 4”).
- Verified: typecheck, lint (no errors), 195 mobile tests; on Expo web at 375 px in pt-PT: a 1:35:00 ride, the typed climbing title and a Cindy feed card.
- Not verified: the photo viewer title, profile cards, a device.

## 2026-12-16: CrossFit scoring fixes (engine 1.10.1)

- A for-time benchmark record now needs the WOD time; the session length is no longer used.
- Impossible benchmark scores are held for review; a WOD time longer than the session is refused (`WOD_PLAUSIBLE` in `config/benchmarks-wod.ts`, limits written from memory: check them).
- The club WOD board has separate tables for women, men and sex not set. The privacy policy says so (en and pt-PT).
- Review: [plan/crossfit-system-review.md](plan/crossfit-system-review.md), items 1 to 3.
- Verified: typecheck, lint (no errors), engine (492), API unit (85), mobile (195) and API e2e (454) tests.
- Not verified: the app screens, a phone or watch.

## 2026-12-16: Test duel ledger and block fix

**Changed.** In a test duel both athletes can now see every attempt at the test inside the week: result, points, day and time, and why one does not count (estimate, held, rejected, from training, or your own from the day before day 1). Above the list, the result that draws level and the one that takes the lead, on your own scoring scale. Audit and remaining phases: [plan/rivalry-duels-audit.md](plan/rivalry-duels-audit.md).

- **Consent:** `Rivalry.shareValues` (migration `20261216200000_rivalry_share_values`, additive, default false) is true only when the challenge was sent and accepted by an app that shows the notice. Running duels and older builds stay points-only. The rival's attempts are also hidden if the friendship ends or either blocks the other. Bodyweight, notes and protocol details are never sent. Per-bodyweight tests are never shared (no test duel uses one today).
- **Block fix:** across a block, `GET /rivalries/:id` returns no day-by-day, no message and no rival attempts. Totals stay, since an active rivalry still runs its course.
- **API first:** deploy the API before the app.

Verified: engine tests (490), mobile tests (194), API unit (85) and e2e (452), typecheck, lint (warnings only). On web against a local API at 375 px: the accept notice, accepting, and the ledger in English. Not verified: pt-PT on screen, the send screen, a finished duel, lower-is-better and timed tests on screen, iOS and Android.

Review fixes (same day): the rival's attempts are only those taken as tests (no values from their training, milestones or health imports); accepting a sharing duel from the rivalry list, the Social list or the Today card opens the duel screen, where the notice is; a result approved after settlement reads "approved after the duel ended"; no target once your last day is over. Verified: typecheck, lint, mobile and API unit tests, API e2e. On this change alone (without other uncommitted work): engine 465, mobile 188, API unit 85, API e2e 440, all passing. The three accept buttons were not tried on screen.

Not done: "counts for your duel" on the test screen, a push when the rival records a result, re-settling after a review, tie-breaks, video proof.

## 2026-12-16: One "What friends see" choice

- Settings, Privacy: Summary (sport, date, duration), Full session, or Full session and maps. "See what friends see" on your own session. Accounts that existed before are asked once, on Home, and keep what they share until they choose.
- New accounts share match results by default. API additive (`publicSessionDetails`, `sharingPromptPending`, `?as=friend`; migration `20261216180000_sharing_choice`): deploy the API first. Older apps keep their switches and cannot choose Summary.
- Summary also applies to guild feeds, photos, saving a route and kudos on a photo. Privacy policy updated.
- Review fixes: the BJJ class recap and the route note now respect Summary; no level is ticked when photos or match results are off, and choosing one asks before turning them on; Portuguese privacy policy updated.
- Verified: typecheck, lint (no errors), engine, API unit, mobile (195) and API e2e (453) tests. On Expo web: the choice, Summary, the confirmation, the custom-mix line, the Home card and “Keep what I share now”, the preview of a run, and pt-PT on the Privacy screen and confirmation.
- Not verified: haptics, a device.

## 2026-12-16: What friends see on a session, fixes from an audit

- The friend session page now shows the match result (with "Share match results" on) and the WOD score (format, Rx/scaled, rounds and reps, time, load; never the note on what was changed). API `activity.wod` is additive: deploy the API first.
- Effort (RPE) is no longer sent to friends; `stats.rpe` is null for them.
- Rows, bikes and carries show metres or calories instead of a count of "reps", carry loads are shown, and they no longer count as lifted volume or "best set".
- Distance sports: one summary (distance, pace or speed, time) in the athlete's language, without the duration ring and the repeated tiles.
- Guild feeds still never show match results (as documented in API.md).
- Verified: typecheck, lint (no errors), engine, API unit, mobile (192) and API e2e (450) tests. On Expo web at phone width against a local API: padel result, CrossFit score and sets, running summary.
- Not verified: a device, pt-PT on screen. Not done: the top volume tile is still in kg for lb users; no splits for friends.

## 2026-12-16 CrossFit review fixes

- Missed lifts no longer count in volume, the strength summary, signature stats, muscle sets, friends' feed or share images. Carries and sleds give no one-rep max.
- Movements written without a WOD format are kept (saved as "Other"). The set options panel closes when sets are added or removed.
- Share images write metres and calories. pt-PT for the set styles.
- Editing a session in an older app keeps the new set details (`keep-set-details.ts`).

Verified: typecheck, lint (no errors), engine, API, mobile and integration tests. Not verified: these fixes on screen or on a device.

## 2026-12-16 CrossFit: distance and calorie sets, set options, benchmarks, WOD timer, club WOD board

The rest of `docs/plan/crossfit-audit.md`.

- Exercise mode `cardio` (metres or calories): rowing, SkiErg, bike, run, shuttle run, swim, handstand walk, bear crawl. Carries and sleds also take metres. Cardio sets earn no strength records and no muscle volume.
- Set options: strict, kipping, butterfly, unbroken, touch-and-go, pause, deficit, missed; tempo; % of 1RM; box height; rest of a complex. A missed set never makes a record; kipping or butterfly reps never count as the strict max-reps test.
- WOD logging: benchmark list with Rx loads, movement builder (the coach's hybrid editor), its own WOD time, and a clock (for time, countdown, EMOM, Tabata).
- Organisations: a WOD board of each member's best per benchmark and Rx/scaled. Off until the member turns it on (`showOnWodBoard`, separate from the XP table). The privacy policy says so.
- Fixes to the previous CrossFit entry: a benchmark time no longer has to be the whole session's length.
- Additive migration `20261216120000_crossfit_sets_and_board`. Engine 1.10.0.

Verified: typecheck, lint (no errors), engine, API unit and mobile tests; API integration tests except one in `match.e2e-spec.ts` (heat map work in progress in the same tree). In the browser against a local API: picked Grace, ran and stopped the clock, saved, added a rowing set, saw the club board.

Not verified: phone and watch, haptics, timer sound (there is none) and behaviour with the screen locked, pt-PT on screen, coach screens, AMRAP, EMOM and Tabata on screen, set options panel on screen. Benchmark loads: written from memory; a web search agreed on Fran, Diane, Elizabeth, Helen, Nancy and DT, mostly from third-party pages, and gave conflicting figures for Karen. Grace, Isabel, Kelly, Murph, Annie, Angie and the AMRAPs were not checked. The plan's "ask 3 to 5 athletes" step was not done.

## 2026-12-16: Friends see the football and rugby heat map; no Save route for them

- With "Share route maps" on (still off by default), friends see the heat map (area of play only, 100 m around the main position) and pitch size on a session, with the route, distance and climb. Heart rate stays private. Consent and privacy texts updated.
- No "Save route" button on football or rugby (app only; the API still accepts it from older builds).

## 2026-12-16: Adding detected activities from the pop-up

User report: "Add it" on the pop-up did not take them to the log.
- "Add it" with one card opens the new activity. A failed or partial add opens the review screen and says why there (it used to close silently).
- "Add all" and the 48-hour auto-add keep a rejected card pending instead of discarding it for good; auto-add then stops retrying it (`DetectedActivity.addFailedAt`, additive migration; deploy the API first). A later sync clears the mark only if the record changed.
- Older app builds keep such a card on the review screen, but may show an "added at" time that has passed.
- Verified: `detected-activities.e2e-spec.ts` (11 tests, including a rejected card), typecheck, lint (warnings only), mobile unit tests.
- Not verified: a device, haptics, the reporter's own data.

## 2026-12-16: Football 5, 7 and 11-a-side pitches; rugby layout

- Pitches are drawn at typical real size: football 40×20 (futsal areas), 60×40 and 105×68; rugby 100×70 with in-goal areas and posts. The app guesses the football format from the ground covered; the athlete picks it on the activity screen (`PUT /activities/:id/pitch`, additive; deploy the API first). Heat map squares start at 2.5 m.
- Friends' view, feed and detected cards use the guess, not the athlete's choice.
- Verified: unit tests, typecheck, lint, API e2e (443; the 2 `migrations.e2e-spec.ts` tests fail on the local test database, which has a migration from other work), football and rugby on Expo web with seeded GPS.
- Not verified: a device, the haptics on choosing a size, real match GPS.

## 2026-12-16: CrossFit: movements, search abbreviations, WOD score and records

From `docs/plan/crossfit-audit.md` (steps 1 and 2).
- 38 movements added (weightlifting, dumbbell and kettlebell, gymnastics, jumps, odd objects). Exercise search also matches abbreviations (T2B, C2B, HSPU, OHS, SDHP, DU). Monostructural work (row, ski, bike, run) is not added: it needs distance and calorie exercises (step 3).
- `wod` and `crossfit` sessions can store `metrics.wod`: format, Rx+ / Rx / Scaled, time cap, extra reps, total reps, load, what was changed. Rounds limit for these is now 500.
- Personal records for named benchmarks, per format and division (needs the exact benchmark name and a chosen division). The first result is the baseline, as elsewhere.
- A coach's hybrid workout for an athlete they coach in CrossFit is now `crossfit`, not `wod`.
- API is additive, no migration: an edit from an older app keeps the stored score; `wod: null` clears it. Engine 1.9.5.
- Release: API first. Older apps show a new movement by its key and an AMRAP record as a decimal.
- Verified: typecheck, lint (no errors), engine WOD and validation tests, API e2e `wod.e2e-spec.ts` (4); full API e2e 443 of 444 before the one test fix, then the WOD file re-run; API unit (85), mobile (189). On Expo web against a local API: the form, the "t2b" search, logging a For time Rx "Fran" and its detail page.
- Not verified: anything on a phone or watch, haptics, pt-PT on screen, the coach screens, AMRAP entry in the browser. One engine test, `heatmap.test.ts`, failed once during this work (part of the pitch heat map change, not this one).
- Not done: WOD score on imported (watch) sessions, the friends' view and share cards.

## 2026-12-16: Football and rugby routes on a drawn pitch

- The route and heat map of football and rugby sessions are drawn on a simulated pitch with that sport's markings, not a street or satellite map (activity screen, friend session, feed preview, detected card). Engine `geo/pitch.ts` turns and sizes the pitch to fit the movement; it is not the real pitch position. Supersedes the satellite map in the entry below.
- Verified: engine and mobile tests, typecheck, lint; activity screen on Expo web with seeded GPS.
- Not verified: a device; how well the pitch lines up with real match GPS. Unchanged: share cards, the small feed thumbnail and the live screen still draw the plain shape.

## 2026-12-16: Football distance, climb and GPS; pitch heat map

An athlete saw distance and elevation on their watch and none of it in the app.
- Apple Watch: football and rugby now offer Outdoor / Indoor; outdoors they record GPS, distance and climb (new distance and map pages). Phone start: field sports start both watches outdoors (it sent indoors before, also to Wear OS).
- Imports: iOS falls back to the distance samples when the workout has no total; Android reads `ElevationGained` (new permission `READ_ELEVATION_GAINED`); a re-sync now fills distance and climb into sessions that lack them.
- Activity screen: climb shows without a distance.
- Heat map: engine `geo/heatmap.ts` (5 m squares with seconds, at most 400), captured on import for football, rugby and unclassified sports as `metrics.heatmap`, drawn on a satellite map (plain squares without native maps). Owner only. Older imports with a route get a "Load heat map" button. No rules or coefficients changed, so no version bump.
- Release: deploy the API first (old API drops `heatmap`), then new phone, Apple Watch and Wear OS builds. Before the Android release, add Elevation gained to the Health apps declaration in the Play Console.
- Verified: engine (473), API unit (85) and e2e (444), mobile tests (189), typecheck, lint (no errors), Swift type-check of the watch app; the heat map and climb on Expo web against the local API with seeded GPS.
- Not verified: anything on a phone or watch (GPS on the pitch, distance collection on Apple Watch, permission prompts, the satellite map, pt-PT on screen); a full watch or native app build. Not done: heat map from phone-only recording (football has no phone GPS), sharing it, separating the halves.

## 2026-12-15: Release: iOS 40, Android 41, Wear OS 1000041

Built locally from a clean worktree of `main` at `469d024` (team-sport tracking, heart-rate curve, match results, opt-in match sharing). The API with the three new migrations was deployed first.
- iOS build 40 (includes the Apple Watch app): uploaded to App Store Connect; Apple processing, then TestFlight.
- Android phone build 41 (versionCode 41): submitted to Google Play closed testing (alpha) with `eas submit`.
- Wear OS: separate artifact. `wear:bundleRelease` signed with the phone app's upload key (certificate SHA-256 matches the phone bundle), versionCode 1000041. Uploaded by hand in the Play Console (Play has a separate Wear OS form factor; `eas submit` cannot target it); accepted. Warning only: no native debug symbols.
- Testers told through `POST /app/releases` (Android 41 now, iOS 40 with the usual 30 minute delay).
- Recipe to repeat: the Android signing key is written to `EAS_LOCAL_BUILD_WORKINGDIR/build/` during a local EAS build; I copied it to `~/.ascensis-signing/` (owner-only) to sign the watch bundle. The Wear OS gradle properties need `ascensis.wear.versionCode` set to 1,000,000 plus the phone's real versionCode, because the config plugin does not see the remote-incremented code.
- Not verified: anything on a real phone or watch, the iOS build after Apple's processing, and the Wear OS release going live to testers.

## 2026-12-15: Opt-in sharing of match results with friends

New privacy switch, "Share match results", off by default (Settings, Privacy). When on, accepted friends see the result and score of your match sessions: a "Win 3–1" line in the feed, on the session page and in recent activities on your profile.
- Never shared: the opponent's name, heart rate, the heart-rate curve, and the win/loss record. Guild feeds never show results, switch or not.
- DB (additive): `Profile.publicMatchResults BOOLEAN NOT NULL DEFAULT false`, migration `20261215130000_public_match_results`. API: accepted by `PATCH /me/profile`, returned with the profile; `photoActivity` adds `match` only when allowed (`publicMatch` keeps just result and score). Old app builds ignore the new field.
- Mobile: toggle in Privacy, `Result` stat first in `photoStats`; en and pt-PT strings.
- Verified: API e2e `match.e2e-spec.ts` (6, new: hidden by default in feed and session page, visible after opting in, no opponent or heart rate in the payload, hidden again after opting out), plus the feed, social, photo, guild and routes suites (59); typecheck, lint, engine and mobile tests; `prisma validate`.
- Not verified: the migration against a production-sized database (it is a single additive column), the toggle and the feed row on a device. Not done: the win/loss record is not shown to friends.

## 2026-12-15: Review of the team-sports work: one fix, full suites run

- Fix: the heart-rate series helper accepted readings up to 250 bpm but `validateActivity` rejects above 230, so one stray reading would have failed a whole health import. The helper now uses `ACTIVITY_LIMITS.heartRate` (30 to 230); new test case.
- Privacy checked in code: friends, the feed, guild feeds and tag invitations only get whitelisted fields (`photoActivity`, `SHARED_METRICS`), so `match`, `hrSeries` and the record are not visible to friends; heart rate stays visible only to the athlete. The football GPS route is new data under the existing route-sharing setting (`publicActivityRoutes`, first and last 200 m cut).
- Verified: engine (462), API unit (85), mobile (188), typecheck, lint (0 errors), and the whole API e2e suite: 437 of 438 pass. The one failure, `auth.e2e-spec.ts` "simultaneous refreshes", passed 3 of 3 when run alone, so it looks like a timing flake under full-suite load; not investigated further.
- Not verified: anything on a device or real watch.

## 2026-12-15: Match result in the manual log form

The result, score and opponent can now be entered while logging a match, not only afterwards on the activity screen.
- One shared `MatchFields` component (result chips, score by sport, opponent) now backs the Match card, the single log/edit form, and the log-the-week and brick rows. A full score decides the result, so the two cannot disagree; `matchFromDraft` turns the draft into what is sent (nothing when empty).
- Editing a logged match: changing or clearing the result in the form is sent (clearing sends `match: null`); the API keeps the stored result for a form that sends none. Imported sessions still add theirs from the activity screen.
- Verified: mobile typecheck, tests (188) and lint (0 errors); API e2e `match.e2e-spec.ts` (5), now including clearing a result through PATCH.
- Not verified: the forms on a device; no unit test for the form wiring.

## 2026-12-15: Wear OS: review screen before a workout is saved

Audit of ending a workout on the watch: End opened an icon-only dialog (no words), the "save" check was red in the normal prompt but grey in the short one, Discard existed only under 60 s, and nothing was ever cancellable once saved.
- Wear OS: End (shown while paused) now opens a full-screen review: time, distance, energy, then labelled buttons. **Save** (big, gold, first), **Keep going** (outlined), **Discard** (red outline, set apart, last). Discard asks again ("Discard workout?") with **Keep workout** first and gold. Back never destroys: from the review it keeps going, from the confirm it returns to the review. The exercise stays paused under the screen, so nothing is lost until Save or Discard. Discard now works for any length. en and pt-PT strings; the old end and short-workout dialogs and their strings are gone.
- Verified on the Wear_Round emulator (454 px): review fits Save and Keep going without scrolling; Discard reached by scrolling; confirm step; Back from the confirm; Discard returns to the sport ring; Save shows "Session complete". `:wear:assembleDebug` builds.
- Not verified: pt-PT on the watch; a small (<1.4") or large-font watch; a long workout's review; that a discarded workout leaves nothing on the phone's live view; a physical watch.
- Not changed (found in the audit): ending from the phone sends `end` straight to the watch and saves with no review; the Apple Watch app still has its old end prompt; the 60 s hint uses one rule for every sport.

## 2026-12-15: Win/loss record per match sport

The Match card stores results; nothing added them up. A match sport's discipline page (Disciplines, then Football, Basketball, Tennis…) now shows a Match record card: wins – draws – losses, win rate, the last five results as W/D/L dots, the current streak (from two in a row), goals / sets / points for and against, and how many sessions still have no result.
- Engine: `matchRecord` in `activities/match.ts`; only sessions with a result count as played, ordered by start time.
- API (additive, read-only): `GET /disciplines/:key/record` (accepted, non-deleted sessions of that discipline), documented in `docs/API.md`. `record: null` for non-match disciplines.
- Mobile: `MatchRecordCard` on `disciplines/[key]`, hidden for removed paths and non-match sports; en and pt-PT strings.
- Verified: engine tests (462), API e2e `match.e2e-spec.ts` (5, new record case) and `disciplines-overview.e2e-spec.ts`, mobile typecheck and tests (188).
- Not verified: how the card looks on a device; the full e2e suite was not run. Not done: no record on the public profile or friends' view, no per-opponent or per-month breakdown, and the record is not on the sport's share card.

## 2026-12-15: Match result card for team and racket sports

Football, basketball, volleyball, rugby, handball, tennis, padel and the wheelchair variants are logged like a gym session: a watch records the time and heart rate, not how the match went. The activity screen now has a Match card to add the result, score and opponent.
- Engine: `activities/match.ts` (`cleanMatch`, `hasMatch`, `matchCanDraw`, `matchScoreUnit`). Draws only in football, rugby, handball and wheelchair rugby; the result follows from a full score; half a score is dropped. `ActivityMetrics.match`. Display only, nothing is scored, so no rules change and no version bump.
- API (additive): `PUT /activities/:id/match` (imported sessions allowed, like BJJ rolls; null clears it), `match` accepted when logging, and a manual session edited from a form that does not carry the result keeps the one stored. Documented in `docs/API.md`.
- Mobile: `MatchCard` under the heart-rate card: a prompt, then result chips, score (goals / sets won / points by sport), opponent, and a saved summary. en and pt-PT strings; `saved` haptic on save (not checked, haptics cannot be tested on web).
- Verified: engine tests (460, new `match.test.ts`), API e2e `match.e2e-spec.ts` (4: result on a watch session, refused cases, edit keeps the result, heart-rate series stored and filled on a later import) plus bjj, detected-activities and integrations e2e (32), mobile typecheck and tests (188).
- Not verified: how the card looks and feels on a device; the full API e2e suite was not run. Not done: the match fields are not in the manual log form (add them from the activity screen after logging), not on share cards or the friends' feed, and no win/loss record per sport yet.

## 2026-12-15: Shared trophy medal no longer squeezed into an oval

The medal on a shared trophy card looked narrow in Android's share sheet. Root cause not reproduced; three likely causes closed off.
- `TrophyArt` now sits in a fixed square that cannot shrink (`flexShrink: 0`, `aspectRatio: 1`); the painted badge uses `resizeMode="contain"`.
- `TrophyCard`: the medal/title column clips instead of overflowing and the medal size is unchanged.
- `captureCard` (`shareImage.ts`) scales to the view's measured aspect instead of forcing 1080×1350/1920.
- Verified: mobile typecheck. Not verified: on an Android device, whether the squeeze is gone; the capture change is untested natively.

## 2026-12-15: Buttons no longer break in longer pt-PT labels

Long Portuguese labels (e.g. "Registar passos diários") wrapped to two lines, left-aligned and cramped, in the shared `Button`.
- `Button` (`apps/mobile/src/components/ui/index.tsx`): label is centred, allowed two lines, shrinks down to 85 % font before wrapping badly, `flexShrink` so the icon never squeezes it; side padding 24 to 16, vertical padding added. Fixes every screen using it.
- `start.tsx` round buttons: fixed `height` became `minHeight`, label centred.
- Audited: other fixed heights found are icons, bars and circles, not text buttons.
- Verified: mobile typecheck. Not verified: how it looks on a device in pt-PT; haptics unchanged.

## 2026-12-15: Heart-rate curve and time in zones on the activity screen

Team and racket sports (football, basketball, rugby…) showed one average heart rate and nothing else. A session with a heart-rate record now keeps a compact series and the activity screen draws it.
- Engine: new `activities/heartRate.ts` (`downsampleHeartRate`, `timeInHeartRateZones`, `heartRateZoneOf`, `maxHeartRateForAge`; zones are 50/60/70/80/90 % of max, 220 − age, the same bands as the watch). `ActivityMetrics.hrSeries` is `[seconds from start, bpm]`, at most 180 averaged points. Validated for range; `fillFromDuplicate` can fill it on a session imported earlier without one. No rules or coefficients changed, so no version bump.
- API (additive): `hrSeries` added to the metrics schema (max 400 points) and to the re-import backfill, so sessions already imported get their series the next time Health Connect is read. Old app builds ignore the field.
- Android import reads the session's `HeartRate` records and sends the series. Needs read access for heart rate, as before.
- iOS import (added later the same day): reads the heart-rate samples tied to the workout in Apple Health (else those recorded between its start and end) and sends the same series. Verified: mobile typecheck, tests (188) and lint. Not verified: on an iPhone or simulator with a real workout (query speed on long workouts, whether samples are tied to the workout); the iOS build was not run.
- Activity screen: new `HeartRateCurveCard` (curve, min/max, minutes in each of the five zones). The average-only card now reads zones against the athlete's own max (birth year from training preferences; 190 without one) instead of fixed 120/140/160/175 bpm, which matches the watch.
- Verified: engine tests (456, new `heart-rate.test.ts`), API tests (85) and typecheck, mobile typecheck and tests (188).
- Not verified: how the card looks on a device; a real Health Connect session end to end; the API e2e suite (not run). Not done: a score/result card for team sports.

## 2026-12-15: App-styled dialogs and action sheets replace the system ones

The friend menu (and 54 other prompts) opened the phone's own dialog, which ignored the app's theme.
- `src/lib/dialog.ts` is the one API: `dialog.alert` (centred confirmation or notice, same arguments as `Alert.alert`), `dialog.menu` (bottom sheet of choices, Cancel apart at the bottom), `dialog.prompt` (confirmation with a text field). `ConfirmDialog`, `ActionSheet` and `DialogHost` live in `src/components/ui/Dialog.tsx`; the host is mounted once in `src/app/_layout.tsx`. Text is translated to pt-PT in the host, so the old `Alert.alert` patch in `lib/i18n` is gone.
- All 55 `Alert.alert` / `Alert.prompt` calls in 37 files now use it. Menus became sheets: friends, attribute result, organisation member, club post, staff snooze. The two iOS-only `Alert.prompt` note fields (staff reports, rejections) now work on Android too. Back button or a tap outside closes a dialog and runs its Cancel action (or `onDismiss`).
- Haptics: `removed` on a destructive choice, `tick` on any other choice, none on Cancel. Not verified (cannot be checked on web).
- Verified: typecheck, lint, mobile tests (188), including `test/dialog-native.test.ts`, which fails if `Alert.alert`, `Alert.prompt` or `ActionSheetIOS` come back.
- Verified in the web build against the local API: the friends menu opens as a sheet, Remove friend swaps to a themed confirm with no gap, and confirming removes the friend, in both the dark and light themes. Tapping outside a confirm closes it (found and fixed: the centring wrapper was swallowing the tap).
- Not verified: iOS or Android (the simulator build failed on a stale `expo-updates` Pod path, so no device run); the text prompt, pt-PT text, Android back button and dialogs taller than the screen. Info-only alerts (such as "Check-in saved") are still blocking dialogs; a toast would suit them better. Date and time pickers, the share sheet and image/file pickers stay native.

## 2026-12-15: Double taps no longer stack the same screen

A player reported that tapping a button very fast opened the same page several times, and they had to go back once per tap.
- Cause: every screen navigates through the global `router` (412 `push`, 48 `back`, 38 `replace`) with no guard, so each tap in the ~300 ms before the transition finished pushed another copy.
- Fix: `src/lib/navGuard.ts` drops a call identical to the previous one (same method and href) within 700 ms. `src/lib/installNavGuard.ts` wraps `router` once at startup from `src/app/_layout.tsx`, so every existing call site is covered without editing them. Different destinations are never blocked. Back, replace and dismiss are covered too, so a double tap on back no longer pops two screens. expo-router overwrites the router's methods when the root layout mounts, so the wrapper is installed as accessors that keep whatever is assigned and still call it through the guard (a plain wrapper was wiped on first render).
- Verified: `test/nav-guard.test.ts` (5 tests), mobile tests (187), typecheck. In the web build against the local API, three clicks fired in the same tick on the home Settings button reached the guard three times and added one history entry; one back press returned to home; a later single tap still opened Settings.
- Not verified: iOS or Android (web uses the same `router`, but no device or simulator run); the 700 ms window is a judgement call. Tab bar taps and native back gestures do not use `router`, so they are not guarded. A modal opened from state rather than `router` can still double-fire; none found in this pass.

## 2026-12-15: Short workouts: watch asks first, phone explains the 0 XP

A 17-second football session was saved like any other and showed "0 XP" with no reason.
- Wear OS: ending a workout under 60 s of active time (`ExerciseService.SHORT_WORKOUT_SEC`) asks "Very short workout" with Save or Discard (a swipe back keeps going). Discard ends the exercise and sends nothing to the phone. en and pt-PT strings. Longer workouts keep the old end prompt.
- Engine: `shortSessionNote(typeKey, durationSec)` returns a plain-language note when a sport that pays XP per minute is under its minimum session length. The activity screen shows it under the XP card when an accepted session earned 0 XP (pt-PT in `i18n/pt.ts`). No rules or coefficients changed, so no version bump.
- Verified: engine tests (451, one new), mobile typecheck and tests (182), and the Wear module now compiles (`./gradlew :wear:compileDebugKotlin --offline`), which also covers the football GPS and heart-rate hint changes from earlier today.
- Not verified: any of the watch screens on a device or emulator; that a discarded workout leaves nothing on the phone's live view; the 60 s threshold is one rule for every sport, while the phone note uses each sport's own minimum.

## 2026-12-15: Watch and phone say why heart rate is missing

A watch session with no heart rate used to look the same as one that never had it. Now:
- Wear OS: the heart-rate page says why there is no number: "Finding your pulse…" while the sensor starts, "Check watch fit" when it loses skin contact (from Health Services availability updates), and "Heart rate off: allow in Settings" when the permission is missing. Without the permission the workout now still starts and records time, energy and distance, instead of asking Health Services for heart rate it may not read. en and pt-PT strings.
- Phone (Android): an Ascensis watch session imported without heart rate shows a notice on the activity. If Health Connect read or write access for heart rate is off, it says so with an "Allow heart rate" button (requests access, opens Health Connect settings if the dialog no longer appears, then re-reads the session). Otherwise it says the session was too short (under 60 s) or that the watch recorded none, with a fit tip. New `heartRateAccess()` on the Android health provider; the notice does not show on iOS.
- Verified: mobile typecheck and unit tests (182).
- Not verified: neither the watch hints nor the phone notice were seen on a device; the exact `sourceApp` value for watch sessions (the check matches "ascensis" in the package name); the 60 s threshold is a guess at the sensor warm-up time. Still open from the audit: the watch does not warn before saving a very short workout, and the 0 XP explanation.

## 2026-12-15: Data export covers everything the athlete owns

`GET /me/export` left out about twenty kinds of data while the screen promised "everything". It now also returns: `bodyweight`, `customExercises`, `workoutTemplates`, `activityPhotos` (base64), `activityRoutes`, `savedRoutes`, `records`, `gameResults`, `progressionEvents`, `attributeHistory`, `specializationRatings`, `detectedActivities`, `notifications` (`preferences`, `items`), `connections` (`external`, `health`), `importJobs`, `challenges`, `friendQuests`, `organisations`, `reactionsGiven`, `entitlements`. Additive only: existing keys are unchanged.
- Left out on purpose: OAuth tokens, push tokens, password-reset and email-change tokens, refresh tokens, and the creator `Referral` row (it belongs to the creator's attribution, not the athlete).
- Verified: new `apps/api/test/export.e2e-spec.ts` (every new section is seeded and checked, another athlete's data and secrets are absent, `grantedBy` is not exposed, JSON round-trips); the 9 existing export-related e2e files still pass; typecheck and lint clean.
- The export screen text (en, pt-PT) now lists the wider contents and says sign-in tokens are left out.
- Not verified: export size and time for an account with many photos (everything is still built in one request); the mobile share sheet with the larger file.

## 2026-12-15: Football and rugby record distance and GPS on Wear OS

A football session on the watch showed no distance, route or pace, because football was flagged as "no distance" like gym sports. Football and rugby now offer the same Outdoor / Indoor choice as running (outdoor by default): outdoors the watch turns on GPS and Health Services distance, shows Heart rate, Distance, Map, Energy and Time pages, and asks for location permission. Indoors they record as before. No pace for these sports (distance only).
- Wear only: `outdoorTracking` on `WearSport` (football, rugby), `WorkoutUi.outdoor`, new string `indoor_no_gps` (en, pt-PT). The Health Connect writer and the phone import already carry distance, so distance covered reaches the activity screen with no phone or API change. Football and rugby are now in the engine's `ROUTE_ACTIVITY_TYPES` (`geo/route.ts`), so the phone imports the route and the API accepts a route submitted with these sessions. No per-km splits for them (not in `SPLIT_ACTIVITY_TYPES`). Engine rebuilt; no rules or coefficients changed, so no version bump. `tracksDistance` is unchanged, so the sports lists stay in step with the Apple Watch app.
- Not done: the Apple Watch football app still records no distance.
- Verified: engine tests (450), mobile tests (182, including the watch sports lists), mobile and API typecheck. The Kotlin compiles (checked later the same day).
- Not verified: a real outdoor football session on a watch (GPS lock, distance, permission prompt, phone import).

## 2026-12-15: Baseline card on Home shows the XP

The Home "Find your baseline" card now reads "10 min · +240 XP · 6 attributes" (pt-PT: "10 min · +240 XP · 6 atributos"). The figure is computed from `XP_RULES.assessment` (`xp` × `baselineMaxPerDay`), not hard-coded, and shown only while the first-day exemption is open (`baselineXpOpen`, same flag as the baseline screen); after that the card keeps the old line "10 min · unlocks 6 attributes", since only 3 tests pay per day then. The Resume state is unchanged. Mobile only, no API change.
- A first, longer wording ("up to +240 XP · unlocks 6 attributes") truncated at 375 px; shortened after checking.
- Verified: mobile typecheck and unit tests; Expo web build at 375 px against the local API with a new local test athlete: the line renders in full in English, and the pt-PT string measures the same width (checked by swapping the text in the element, not by switching the app language).
- Not verified: smaller phones (320 px), larger system font sizes, a real device.

## 2026-12-15: Guild join no longer fails when the leader's account is gone

Sentry ASCENSIS-SERVER-G: `POST /guilds/:id/join` returned 500 after the member was already added, because the "joined" notification went to a leader id with no matching user (`Guild.leaderId` has no foreign key) and broke `Notification_userId_fkey`.
- API: `NotificationsService.create` now skips recipients whose account no longer exists, for every caller. No schema change.
- Skipped recipients are logged as a warning. `GuildsController.addMember` now treats the leader notification as best-effort (try/catch + log), so a notification failure can't fail a join that already committed.
- Tests: unit spec `notifications.service.spec.ts`; e2e case in `guilds.e2e-spec.ts` joining a guild whose leader id has no user.
- Verified: typecheck, lint, API unit tests, `guilds.e2e-spec.ts` (17) against the local database. Not verified: the rest of the e2e suite, the real production case. Open question: guilds whose leader was deleted stay leaderless; check with `SELECT g.id FROM "Guild" g LEFT JOIN "User" u ON u.id = g."leaderId" WHERE u.id IS NULL`.

## 2026-12-15: Main and helping muscles on custom exercises

A user asked for more than four muscles. Instead of a bigger cap, custom exercises now split muscles like the catalogue: up to 4 main (a full set each) and up to 8 helping (half a set each), so a long list can't inflate the body map.
- Engine 1.9.4: `MAX_CUSTOM_SECONDARY_MUSCLES`, `musclesFor`/`muscleSets` accept `{ primary, secondary }` (a bare list still means main only). `docs/PROGRESSION.md` section 11b3.
- API: `CustomExercise.secondaryMuscles` (additive migration `20261215120000_custom_exercise_secondary_muscles`), accepted by POST and PATCH and returned in the view; a one-sided PATCH is checked against what is stored so the lists never overlap. Old app builds keep working (they send main only). Deploy the API first.
- App: the picker cycles each tap off, main, helping, off (`lib/musclePick.ts`); figure taps give a `tick`. Fixed along the way: create now needs a 2-character name like the API, and one pending exercise the server refuses no longer blocks the rest of the sync.
- Verified: typecheck, lint (0 errors), engine tests (450, one new), mobile tests (182, three new), engine build, API e2e for `track-a` and `profile` (44). Not verified: the full API e2e suite, the picker on a device or in the browser, pt-PT on screen, haptics (not checkable on web), the migration on production data.

## 2026-12-15: Personal water target

- Athletes can set their daily water target (1.5–4 L, or "From bodyweight") under Training preferences > Water. It replaces the 30 ml/kg formula for the daily and weekly water quests and the +10 XP grant; a new target recalculates today only. The hydration log screen and the water quest card now show the target. The target chips include a custom value (500–6000 ml); re-picking the current value saves nothing and gives no haptic. New API e2e test for the field.
- API: nullable `Profile.hydrationTargetMl` (additive migration `20261215100000_hydration_target`), accepted by `PATCH /progression/preferences` (500–6000 ml) and returned with `hydrationTargetResolvedMl`, which is null when it would be derived from a hidden bodyweight. Engine 1.9.3 (no change to default numbers).
- Verified: typecheck, lint (0 errors), engine tests (449, one new for the target), mobile tests (179), engine build, Prisma client regenerated. Not verified: the migration against a database, API e2e tests, the screens on a device; haptics (`saved` on choosing a target) can't be checked on web; pt-PT on screen.

## 2026-12-15: pt-PT translation audit

- Added pt-PT for 7 strings with no entry (week log "{count} TO GO", "Finish every session to log them.", "Recent", "Loading", "Saved to your library.", two coaching placeholders) and for "goal"/"goals" (meta/metas).
- Fixed a mixed-language sentence on the Together card ("…paired with a friend em one shared goal. Adicionar friend to join in."): a multi-sentence text is now matched by a template that spells out most of it before being split into sentences (`packages/engine/src/i18n/index.ts`).
- New `apps/mobile/test/pt-coverage.test.ts` fails when a literal `tr('…')` text has no pt-PT entry.
- Verified: engine (447) and mobile (179) tests, engine build, the Together sentence in Node. Not verified: pt-PT on screen; text built at runtime or outside `tr(`.

## 2026-12-14: Creator club privacy and counting fixes

From an audit of the creator program.
- A creator's roster CSV gave account names; it now gives character names.
- Members saw each other's cards in club challenge standings. Those not on the club leaderboard now show as "Club member"; ranks and counts are unchanged.
- A block between creator and member, either way, now ends the membership.
- A minor who joined at sign-up (age unknown then) is removed, when their birth year is saved, from a club that hides from minors.
- A code added during a free trial counted as paid, and "paying now" included trials. New `User.firstPaidAt` (migration `20261214160000_user_first_paid`, additive), set by the purchase webhook; both totals use real payments only.
- Fixed the stale change-password test (400, not 401).
- Verified: typecheck, lint (no errors), unit tests, all 429 API integration tests. Not verified: the app screens on a device or web, real store events, pt-PT on screen. Deploy the API first.
- Existing data: accounts that paid before this migration have no `firstPaidAt`; their referral keeps its date, but a code added later counts only from the next renewal. Trial-only referrals wrongly marked paid before are not corrected and still count in both totals. Blocks and under-age memberships that already exist are not cleaned up.
- Follow-up, same day: a club link's code now survives sign-in, email verification and setup (kept 7 days on the device, `lib/pendingJoin.ts`); a club can only be given to an account with a verified email (409 otherwise); of simultaneous token refreshes only one succeeds (the rest get 401, without ending the session family). Verified: all 430 API tests, typecheck, lint, unit tests, and on web: club link while signed out → sign-in → join screen. Not verified: the verify-email and setup paths on screen, any of it on iOS or Android.

## 2026-12-14: Change email

- Settings → Account → Change email: current password + new address; the change happens only after the new address confirms in the browser (1 h). The old address is notified at request and after the change, and can undo for 72 h (restores the address, signs everyone out, locks the password, mails a reset). Rules in API.md. Password changes and resets void a waiting request.
- Additive: `EmailChange` table (migration `20261214150000_email_change`, rows removed after 30 days). Links are plain web pages, so no new app routes. Deploy the API before the app.
- Verified: typecheck, lint (no errors), unit tests, all 423 API integration tests (8 new), and on web against the local API: open the form, request, waiting state, cancel. Not verified: iOS and Android, haptics (`saved`, `removed`), the emails and web pages as rendered by a real mail client and browser, pt-PT on screen.
- Also fixed: change password now uses the sign-in pause, and a wrong current password answers 400 instead of 401, so the app no longer sends it twice (old builds included).
- Also fixed: the fifth wrong password now warns a verified owner by email when it comes from change password or change email too (it used to warn only from sign-in). Verified: typecheck, lint, all 429 API integration tests (1 new). Not verified: the email in a real mail client.
- That warning has its own wording for a signed-in session (English and pt-PT), without the sign-in email's "nobody got in". Verified: typecheck, lint, unit tests, all 430 API integration tests. Not verified: the email in a real mail client.
- Not covered: an account still waiting to verify its first email cannot use this to fix a typo.

## 2026-12-14: Milestone XP reminders

- Fixed: a finished milestone with unclaimed XP never triggered the evening "XP waiting" reminder. Milestones end on `9999-12-31`; adding the claim grace gave `"+010000-01"`, which sorts before any real date as text, so the reminder service dropped them as expired. New `lastClaimDay` in `reminders/pick.ts` returns null for open-ended quests and is used by the service filter and by the "expires soon" check (which would otherwise have warned about milestones every evening).
- A finished milestone is reminded about only for 7 days (the claim grace) after the local day it was finished (`completedAt`; none without it), via `lastReminderDay`. It stays claimable for ever; without this limit, the fix would have sent every reachable athlete with an old unclaimed milestone a push every evening, indefinitely.
- The integration test `reminders.e2e-spec.ts` had been passing only on days when the daily quest draw included one a 6 km run completes; it failed on 14 Dec on a clean checkout too.
- Verified: API unit tests (3 new in `pick.spec.ts`), `reminders.e2e-spec.ts` with a new case (a milestone finished 30 days ago gets no reminder), and the full integration suite except one auth test that failed while another session was editing auth (it passes run alone). Not verified: a reminder on a device.

## 2026-12-14: Live GPS distance accuracy

Follow-up to a GPS distance audit (a 10 km target run whose route measured 9.94 km).
- Engine: one live rule, `addFix`, now drives live distance, `movingLengthM` and per-km splits (a first version left splits on the old rule, so a GPS jump made them too fast; fixed the same day, with tests): refuses fixes with negative accuracy, skips impossible jumps (12 m/s on foot, 30 cycling; 3 in a row restart the track), records gaps over 15 s (still bridged with the straight line) and counts received/accepted/refused fixes. `gpsQuality` flags a session as incomplete. Rules in PROGRESSION §13b. `ENGINE_VERSION` not bumped: no progression output changes, and a bump would recalculate every athlete.
- App: distance, last fix and GPS counters are written to a small file every 2 s (was 15 s with the whole track) and restored over an older full copy of the same session; the warm-up fix (the green dot) seeds the track so the first metres are not lost; a distance target is reached only on the raw value and "to go" never shows 0.00 before then; the live screen warns "GPS signal incomplete" and, when only foreground location is granted, that locking the phone stops distance (in red with a distance target). pt-PT added.
- API: additive `ActivityRoute.gpsDiagnostics` (JSONB, migration `20261214120000_activity_route_gps_diagnostics`) from an optional `gps` field on `POST /activities`, stored only with a route, never returned. Old apps send nothing; new apps on the old API have it stripped.
- Verified: typecheck (all packages), lint (no errors), engine tests (10 new: accuracy null/-1/50/50.01, rejected corner fix, long gap, jump and reset, cycling speed, equal timestamps, quality, splits unchanged by a jump or an invalid fix, splits across a track restart), API and mobile unit tests. Not verified: anything on a device (sampling rate actually delivered, locked-phone behaviour, hard-kill recovery, the warm-up seed, the new lines on the live screen), the migration against a database (`pnpm test:e2e` not run), and that the 2 s tally write has no battery cost worth noting. No haptics changed.
- Not done: diagnostics are not shown anywhere (query the DB); no platform workout-distance source for phone sessions; distance-target sessions are still allowed without background permission (warned, not blocked).

## 2026-12-14: Disciplines overview

- Profile cleanup: removed the Practice hours and My sports sections from Profile, since the Disciplines overview now covers both (hours, the next-rank progress line, and the hub action). The path card's Mastery figure now also shows the rank name (e.g. "1 h · Beginner"). Verified: typecheck, lint, mobile tests. Not verified on screen.

- Added `/disciplines` (from the Profile tab's stats, a "Disciplines" card): your paths with power, mastery hours, one progress line (belt, next mastery tier) and an explicit action ("Open hub", "View belt path", "View path"); recent progression (≤5 items, 30 local days, hidden when empty); and other paths (removed or practised-only), which always open the detail view read-only, explain the re-enrolment rule and link on to the hub or belt page; "Add to paths" opens the editor with that path already in the draft. Routing: hub (BJJ, Strength, Running, Hybrid, CrossFit), else belt page (Judo, Karate), else a new generic detail view `/disciplines/[key]` (power, mastery, last practised, sessions this week, attributes, milestones, recent activity).
- API: additive `GET /disciplines/overview`, one aggregated read with a fixed number of queries (no per-discipline calls). Recent progression uses existing milestones and power snapshots only (power measured from the last snapshot before the 30-day window); sessions this week are counted in the database; progression items for a removed path open its read-only detail view; mastery-tier changes are not in the feed because no per-discipline mastery history is stored.
- Profile editor: discipline chips grouped by family (display only), a checkmark and a spoken "selected / not selected" state; removing shows "X removed from draft. Not saved yet." with Undo (removals stack and are put back one at a time, latest first, for 6 s; other edits stay); removing the main path no longer silently picks another: Save asks you to choose one, next to the Save button. Copy now reads "Years of practice before Ascensis" with "Count active practice only; do not count breaks." pt-PT added for all new text.
- Telemetry: `disciplines_viewed`, `discipline_card_opened` (discipline, destination, active), `discipline_progression_opened`, `discipline_detail_viewed`: the Phase 4 inputs for deciding new hubs.
- Verified: typechecks, lint (no new warnings), engine/mobile/API unit tests including week-boundary and timezone cases, and `test/disciplines-overview.e2e-spec.ts` plus `profile.e2e-spec.ts`. Not verified: any screen on web, iOS or Android; haptics (removing a discipline now uses `removed`, adding uses `tick`); pt-PT on screen. Path names (e.g. "The Binding Art") stay untranslated, as elsewhere.

## 2026-12-13: Integration tests green again

- Fixed stale tests only: imports, detected and route tests used Strava as a source (now skipped by design); the hybrid combo test failed whenever its lifts and run fell in different months.
- Verified: all 413 API integration tests and typechecks. Open: the Android watch guides still tell Huawei and Suunto athletes to go through Strava, which syncs now skip.

## 2026-12-13: Portuguese sport-picker translation audit

- Confirmed all classification and picker UI strings have pt-PT translations; added the missing `Yoga / pilates` activity name translation (`Ioga / pilates`).
- Verified: activity catalogue translation audit, engine build, and mobile typecheck.

## 2026-12-13: Friends can see your sticker book

- Added `GET /players/:userId/stickers` and a read-only book on friends' profiles (earned and pinned only, no day counts). Follows the trophies privacy setting, which is on by default, so existing books become visible to friends. API deploys before the app.
- Verified: typechecks and tests where run. Not verified: the screen on any platform.

## 2026-12-13: Stickers need 5 days

- Changed (engine 1.9.2): every base sport sticker now needs 5 days of that sport, not 1. Blue, purple and black belt unchanged (10/50/400). Athletes with fewer than 5 days lose those stickers; a pinned one is cleared on their next progression sync, and player cards hide it straight away. App builds older than this one still say "Log one session" on locked base stickers.
- Verified: see the engine tests and typechecks. Not verified: in the app on any platform.

## 2026-12-13: Confirm imported sport classification

- Added an explicit confirmation before classifying an imported `other_sport` activity, including the bulk Padel action, with a warning that the current UI does not yet support changing the choice afterwards.
- Verified: mobile typecheck, mobile lint with no errors, and `git diff --check`. Existing repository lint warnings remain.

## 2026-12-13: Sticker art fixes

- Judo and the base Jiu-Jitsu sticker now wear white belts (coloured belts are earned by the Jiu-Jitsu variants). Filled a see-through gap in the volleyball sticker's border.
- Verified: art reviewed as images, mobile tests; `test/stickers.e2e-spec.ts` (4 passing) and all typechecks. Not verified: the art on a device.

## 2026-12-13: A sticker for every sport

- Added Karate, Wrestling, Rugby, Snow Sports and the seven adaptive sports. All 33 sport families now have a sticker (34 stickers), with a test that keeps it so.
- Verified: engine and mobile tests, mobile typecheck, art reviewed as images. Not verified: these in the app on any platform; adaptive art not reviewed by an adaptive athlete.

## 2026-12-13: Sticky session log controls

- Changed: only the compact session controls stay sticky while scrolling, including friend sessions; the hero image and title continue to scroll normally.
- Verified: `pnpm --filter @ascensis/mobile typecheck`.
- Not verified: device UI behavior.

## 2026-12-13: Full imported-sport picker

- Replaced the limited hard-coded sport alert with a searchable, scrollable picker generated from the Reality activity catalogue. Recent sports appear first, followed by grouped sports; lifestyle activities are excluded.
- Verified: mobile typecheck, mobile lint with no errors, and `git diff --check`. Existing repository lint warnings remain outside this change.

## 2026-12-13: Eleven new sport stickers

- Added Walking and Hiking, Mobility and Yoga, Surfing, Volleyball, Handball, Rowing, Judo, Dance, Conditioning, CrossFit and Climbing (384px webp, `gpt_image_2_6` with the original mascot as reference). 23 sport stickers in all.
- Release order: ship the app update (with the unknown-sticker filter) before deploying the API, or older installs overcount.
- Verified: engine and mobile tests, mobile typecheck; on web the book listed the first 8 new ones (20 then) with locked silhouettes. Not verified: earned art in the app, share sheet, iOS, Android, pt-PT on screen.

## 2026-12-13: Sticker fixes

- The app ignores owned stickers it does not know, so a newer API can no longer push the count past the total. Builds need this update before new stickers are added to the API.
- The profile's sticker card rereads what has been seen each time the screen regains focus.
- With recognition private, the book says a pinned sticker doesn't show (it is hidden on your own profile too).
- Para swimming now earns the Swimming sticker.
- Verified: engine build, sticker and mobile tests, mobile typecheck, lint on the touched files. On web against the local API: a para swim earns Swimming, the private-trophies line shows, and the profile card updates on returning to the tab. Not verified: iOS, Android, pt-PT on screen, an app meeting an unknown sticker ID, API e2e tests.

## 2026-12-13: Other-sport classification inbox

- Added a Health Data inbox card for imported `other_sport` activities, individual review links, and a bulk “Classify as Padel” action.
- Added server endpoints for review listing and bulk classification; each classification uses the existing validated activity update and progression recalculation path.
- Verified: `pnpm --filter @ascensis/mobile typecheck` and `git diff --check`. API typecheck remains blocked by the unrelated stale Prisma client missing `Character.pinnedSticker`.

## 2026-12-13: Classify imported other-sport activities

- Added a sport chooser on `other_sport` activity details, including Padel, Tennis, Football, Strength training and Walking. Classification updates the activity type/category and runs the normal progression recalculation.
- Imported measurements remain protected; only an ambiguous `other_sport` type can be classified.
- Verified: mobile typecheck. API typecheck remains blocked by the unrelated stale Prisma client missing `Character.pinnedSticker`.

## 2026-12-13: Friend distance-sport activity recap

- Friend-facing running, walking, cycling, rowing, swimming and adaptive distance sessions now lead with a dedicated distance plus pace/speed summary instead of making the friend scan a generic duration ring and metric grid. Swimming now includes its pace per 100 m.
- When the activity payload has no usable `distanceKm`, the screen now says so explicitly; the API serializer was confirmed to read `metrics.distanceKm`, so the screenshot reflects missing imported activity data rather than a deliberate privacy filter.
- Verified: mobile typecheck. Not verified: the affected Strava activity after re-sync, and the new layout on iOS/Android.

## 2026-12-13: Exclude Strava health duplicates

- Apple Health and Health Connect syncs now skip workouts whose source app/data origin is Strava, preventing duplicate Strava copies from becoming Ascensis activities. The API also enforces this for older app builds.
- Padel already has a dedicated `padel` activity type; Apple Health `paddleSports` resolves to it before the broader paddling type.
- Verified: mobile typecheck. API typecheck is currently blocked by an unrelated stale Prisma client missing `Character.pinnedSticker`.
- Not changed: existing imported Strava activities remain in the database; automatic promotion/cleanup and elapsed/moving duration storage are separate follow-ups.

> Launch hardening (kill switches, `/ready`, request ids, the daylight-saving fix, the restore drill) and the checklist of what still needs doing by hand are in [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) (2026-11-29).

State of the project on 2026-11-10, engine 1.0.0. This page separates what is implemented and verified from what is implemented but unverified, and from what is not done.

## 2026-12-12: Safe 100k-user load simulator

- Added `tools/load-test.mjs` and `pnpm load:test` for bounded, read-only public or authenticated API simulations, including per-route p50/p95/p99 latency, status counts and error rate. Added [LOAD_TESTING.md](LOAD_TESTING.md) with staging-only usage and acceptance gates.
- Verified: script syntax and package JSON parse. Not verified: a live 100,000-user run; that requires a disposable staging API/database and fixture access tokens.

## 2026-12-11: Week and brick cards, follow-up fixes

- **Week card makes no requests.** It is built from the rows the athlete just sent; the API keeps them in order, so each row is matched to its result by position. Held sessions stay off the card. Before this, a week fired up to 21 activity requests.
- **Date range.** The week card shows the days it covers ("4–10 Dec", "28 Nov – 4 Dec", "4–10 dez."), not one date. A day and month name are used because pt-PT's short date is numeric.
- **API (additive):** `achievement_unlocked` events now carry `category`, so the card draws the right medal without another fetch. Older apps ignore the field.
- **Brick total** is still the sum of the legs, with no transitions, the same as the brick form's own "Total time". This is a decision, recorded in `share/group.ts`.
- **Session sheet fix:** the sheet in Log the week and the brick form (`ValueSheet`) had no height limit, so the full activity list covered the screen and hid Done and the close area. It now stops at 88% of the screen and its content scrolls. Checked in the simulator: the list scrolls, Done shows, and tapping above the sheet closes it.
- Code split: the pure builders live in `components/share/group.ts`. `GroupRecap` is now `BrickRecap` and `WeekRecap`.
- **Verified:**
  - `test/group-card.test.ts` adds 15 tests (leg order, totals, units, weekday rows, untimed rows dropped, every date-range case, pt-PT, unlock parsing with and without a category).
  - Mobile: 177 tests pass, typecheck and lint pass.
  - API progression e2e: 35 tests pass, including the new category assertion.
- **Checked in the simulator:** a week of 8 sessions (Sat 5 to Fri 11 Dec). The card reads "5–11 Dec", lists 7 rows in day order with weekdays, then "+1 more"; the total is 14 min. Story and Post both lay out cleanly.
- **Ring sign fix:** the XP ring on Log the week and the brick form always added "+", so a net loss read "+-70" (seen on a test account past its daily load). It now shows a sign only when positive. The cards already hide XP that isn't positive. Typecheck only; the ring was not re-checked on screen.
- **Not verified on screen:**
  - The brick card after the `BrickRecap` rename (typecheck only).
  - The card animation.
  - Haptics (can't be checked on the simulator).

## 2026-12-11: "Log something" evening push

- **API (needs a deploy):** new evening reminder `log_nudge` ("Nothing logged today" / "Did something today? Log it, even a short walk counts."), `data: { screen: 'log' }`. It goes out between 18:00 and 21:00 local only when the athlete has not opened the app today (local date of `profile.lastSeenAt`, set by `GET /auth/session` on each app start) and has no activity dated today. It is the lowest evening priority, so it never adds a second push on a day another evening reminder goes out. Skipped when `lastSeenAt` is missing (old builds) or older than 14 days (`LOG_NUDGE_ACTIVE_DAYS`), so long-gone athletes are not pushed every night. Uses the existing `reminder` category, so the existing toggle turns it off; pauses are respected. No migration.
- **App:** a `log` push opens `/log`. Old builds ignore the unknown screen and just open the app. pt-PT strings in `packages/engine/src/i18n/pt.ts`.
- **Verified:** typecheck; unit tests (`pick.spec.ts` new case, `notification-target.test.ts` new case); `reminders.e2e-spec.ts` 7/7 including a new test (quiet athlete nudged; one who opened the app today and one not seen for 30 days are not).
- **Not verified:** a real push on a device, the tap opening the log screen. `lastSeenAt` only updates on a cold app start, so someone who only resumed the app from the background today may still get the nudge if they logged nothing. The notification settings description still lists the older reminder kinds only.

## 2026-12-11: Finished rivalries (1v1) get a share card

A finished rivalry or test duel used to share only a sentence of text. Its screen now shows "Your result": an image card (`kind: 'rivalry'`, `components/share/templates/versus.tsx`) with the result ("Rivalry won", "Test duel drawn", "Rivalry concluded" for a loss, as the notification says), what was measured, both athletes with their final scores and initials, the tug bar, the margin ("Won by 2 days"), then the XP, the head-to-head record and the length. The footer's Share opens the usual share sheet on that card, with a new "Head to head" sticker (`versus`); where images cannot be shared (web) it still shares the sentence. `?share=1` opens the sheet on its own. The card's wording is neutral ("Won by", "Vitória por"), not the screen's "you won by". New `CardRecap` / `useCardAthlete` hold the in-page card for rivalries and challenges. Analytics: `rivalry_shared`.

A rivalry settles in the background, so it never reaches the celebration popup or a log result; the "Rivalry won" notification opens the rivalry screen, where the card now is.

Review fixes (same day): a share sheet opened from a popup or a Share link waits until no celebration is showing (on iOS they draw over it); a challenge card shows your place only when the standings are whole (the API sends the top 100); the rivalry Share waits for its card instead of falling back to text.

Verified: mobile typecheck, tests (sticker tests updated), lint (no new warnings); on web (local API, 375 px) a won rivalry's card in English and pt-PT. Not verified: the share sheet, the versus sticker and `?share=1` (no image sharing on web), a lost or drawn card, a test duel card, and the XP tile (the test rivalry was settled by hand, without XP).

## 2026-12-11: Finished challenges get a share card and a moment

Sharing a finished challenge used to be possible only from the Trophy Room, the card showed only the medal, and the log result called it a quest. Now:

- **Challenge screen:** a completed challenge shows "Your medal": the share card itself (medal, "Challenge completed", title, then tiles for the result, your place when others were in it, and the XP), with Share under it, as a logged session has its recap (`ChallengeRecap`). Opened with `?share=1`, the share sheet opens on its own.
- **Log result:** a finished challenge reads "Challenge complete: …" with a flag, not "Quest complete", and has its own Share, which goes to the challenge screen and opens the sheet. A challenge taken back ("Challenge reopened: …") is listed too.
- **Celebration popup:** `challenge_completed` is now a popup with the challenge medal and the XP, and a Share button (devices that can share images). Share skips the rating prompt a closed popup may bring.
- **Card:** challenge medals carry result tiles (`components/share/challenge.ts`, pure helpers in `challengeParts.ts`); the goal tile shows only when the goal was not reached, since progress stops at the goal. The medal sticker adds the same line. The share sheet title says "Share your challenge". The Trophy Room uses the same card (result and XP; it has no place).
- **Shelf sticker:** challenge medals show a plain count ("Challenge medals · 3"), not "3/3".
- **API (additive):** `GET /challenges/:id` adds `myCompletedAt`; the trophy room's challenge medals add `objective` and `progress`; the `challenge_completed` event adds `kind`. Older apps ignore them, and the new app falls back when they are missing (today's date; no result tiles in the Trophy Room).

Verified: mobile and API typecheck, mobile tests (new `challenge-share.test.ts`), lint (no new warnings), the social e2e suite with new assertions for the three API fields. On web (local API, 375 px): the challenge screen's card in English and pt-PT, the popup after logging the walk that completed a challenge, and the log result line. The full e2e run had one failure outside this change (`sports.e2e-spec` hybrid `combo_30_300` milestone). Not verified: every Share button and the share sheet itself (web cannot share images, so they are hidden there), the `?share=1` auto-open, and the Trophy Room challenge share, all of which need a device.

## 2026-12-11: The logged week gets a share card

The week log's result screen used to show only the XP ring. It now shows a "My week" card under it, made by the brick's recap (renamed `GroupRecap`, one component for both): the week's total time, then each timed session in order with its weekday, sport icon, distance and time (the first 7, then "+N more"), with the XP matching the ring. Held sessions stay off the card until they are reviewed; a week with no timed session (meals, sleep) shows no card. Share opens the usual sheet on the list sticker; stickers say "My week" and use the scroll icon of the Log screen's week button. The data carries a `group` field ('brick' | 'week') instead of guessing from the legs. Mobile only; pt-PT "A minha semana" added. Verified: typecheck, mobile tests (162, new week cases), lint clean on touched files; on the iPhone 17 Pro simulator against the local API, a two-session week logged, the card's +18 XP matched the ring, and the Story and Sticker views rendered. The check removed a redundant "Sessions 2" tile and fixed the weekday column (cut off, then misaligned) on the list sticker. Not verified: a week longer than 7 sessions on screen, the Post layout for the week, and haptics.

## 2026-12-11: Brick sessions get a share card

The brick result screen used to show only the XP ring. It now shows one recap card for the whole session (`BrickRecap`): the total time, each leg in order with its sport icon, distance and time, plus records, trophies and XP gathered from all legs. Share opens the usual share sheet, which has a new "Legs" sticker that it opens on. If any leg is held for review, the card is replaced by the held notice, as for a single session. No route or photo goes on the card, because one leg's would misdescribe the session. Sharing a single leg from its own activity page is unchanged and still shows just that leg. Mobile only; no API change. The card's XP is the session's total gain, the same number as the ring above it (trophy XP included). Every sticker names the session "Brick", not after its first leg, and the share sheet opens on the Legs design even when a leg unlocked a trophy. Verified: typecheck, mobile tests (156, new sticker cases), lint clean on the touched files; on the iPhone 17 Pro simulator against the local API, a swim/bike/run brick logged and the card and the Story/Sticker designs in the share sheet rendered correctly. The simulator check exposed three issues, all fixed afterwards: the XP mismatch (+105 vs +203), a redundant "Legs 3" tile, and the "Swimming" label plus trophy-first order in the stickers. A third brick then confirmed the fixes on screen: no Legs tile, the share sheet opens on Legs, every sticker says "Brick", and the Post layout renders correctly. That session earned +0 (daily limits), and the card left out the XP to match the ring; a non-zero match is covered by tests only. Brick stickers now use the bolt icon (as on the Log screen's brick button) instead of the first leg's sport icon; checked on the simulator. Not verified: the count-up animation and haptics (only checkable on a physical device).

## 2026-12-11: + menu dims around the floating tab bar on iOS

The backdrop behind the + action sheet used to stop at the top of the tab bar, so on iOS (floating glass bar) the content beside and below the bar stayed bright. It now covers the whole screen and sits behind the bar, so only the bar and the sheet stay lit. Android (bar at the very bottom) is unchanged. Verified: typecheck. Not verified: on an iOS device or simulator.

## 2026-12-11: Tell testers when a new test build is uploaded

- `pnpm release:mobile` now records each build on the API right after its upload to TestFlight or Google Play succeeds (`POST /app/releases`, new additive `AppRelease` table). Testers on an older **build number** then see the "update available" card: Android at once, iOS 30 minutes later (Apple's processing). Test builds all stay version 1.0.0, so build numbers are what is compared. `--no-announce` skips it; `--announce <EAS build id>` records a build uploaded by hand.
- Setup: set `RELEASE_TOKEN` (32+ characters) on the API, the same value as `ASCENSIS_RELEASE_TOKEN` in the shell that runs the release, and `APP_IOS_UPDATE_URL=itms-beta://` so the iOS button opens TestFlight. Android testers update from the normal Play listing.
- Verified: e2e for the endpoint (token required, iOS delay, repeated announcement ignored), unit tests for the build-number comparison, typecheck, lint, the script parses and the EAS field names (`appVersion`, `appBuildVersion`) match a past release log. Not verified: a real release run calling production, the card on a device, `itms-beta://` opening TestFlight. Play closed testing can take longer than the upload to reach testers (Google review), so the Android card may appear before the build is installable.

## 2026-12-11: Store update prompt

- New public `GET /api/v1/app/version?platform=` returns the latest store version, the minimum supported version and the store link, from four optional env vars: `APP_LATEST_VERSION_IOS`, `APP_LATEST_VERSION_ANDROID`, `APP_MIN_VERSION_IOS`, `APP_MIN_VERSION_ANDROID`. Unset means no prompt, so deploying changes nothing until they are set.
- The app checks on launch and on return to the foreground (at most every 6 hours). If its native version is below `latest`, a dismissible card offers the store; dismissing hides it until the next version. If it is below the minimum, a full screen blocks the app with only an Update button. Offline, on any error, or without a store link (`APP_STORE_ID` unset on iOS), nothing shows. English and pt-PT.
- Release step: bump `APP_LATEST_VERSION_*` only after the build is live in that store; use the minimum only for real breaking changes. Over-the-air updates need no bump.
- Verified: typecheck, lint, unit tests (API controller, version comparison). Not verified: the card and blocking screen on a device or simulator, the endpoint against a running API, and the store links opening. Only builds that include this code can show the prompt; existing builds will not.

## 2026-12-11: Pin a sticker to your profile (sticker plan, phase 2)

- Sticker book: an earned sticker's large view has "Pin to profile" (or "Unpin from profile"). The pinned sticker sits on the bottom-left of the profile photo, opposite the badge; friends see it on your profile, and on your own it opens the sticker book.
- API (additive): new column `Character.pinnedSticker` (migration `20261211150000_pinned_sticker`); `PUT /me/stickers/pin { id | null }` refuses a sticker you have not earned (403); `GET /me/stickers` also returns `pinned`; player cards carry `pinnedSticker` (older apps ignore it). A recalculation unpins a sticker the athlete no longer owns (sessions deleted).
- In the book, the pinned sticker has a gold border, a "Pinned" tag and "On your profile" under its name (verified on web).
- Analytics (PostHog, opt-in): `sticker_book_opened` (`from`: `profile_card` with `owned` and `announced` = first / new / none, or `pinned_sticker`), `sticker_pinned` and `sticker_unpinned` (`sticker`). Not seen arriving: PostHog is off on web and in dev builds.
- Review fixes: the record of announced stickers is per account on the device (`ascensis.stickers.seen.v1.<userId>`); a failed pin or unpin says so; a pinned sticker is hidden from others when the athlete keeps recognition private; pinning without a character answers 404 instead of 500; no haptic on opening a sticker (navigation). Verified on web: the first-time message and the per-account key. API tests: `test/stickers.e2e-spec.ts` (earning, 403 and 400 on pin, pin and unpin, hidden when recognition is private, unpinned when the run is deleted, 404 without a character), 4 passing.
- "Use in share" from the book and showing rarity are parked in `docs/plan/sticker-packs.md` §9b.
- Verified: typecheck (API, mobile); engine, API and mobile tests; migration applied to the local database. Against the local API: pinning an unearned sticker answers 403; pinning Running from the book on web shows it on the profile photo; unpinning clears it on the server. Fixed a button nested inside the modal's backdrop button (a web console error).
- Not verified: iOS and Android, a friend viewing a pinned sticker, the auto-unpin after deleting sessions, pt-PT on screen, and the saved and removed haptics.

## 2026-12-11: Earned sport stickers and the sticker book (sticker plan, phase 2)

- 12 sport stickers (384px webp, cleaned like the vibes): running, cycling, swimming, strength, striking, football, basketball, racket (tennis or padel), jiu-jitsu, and jiu-jitsu blue, purple and black belt variants.
- Engine 1.9.1 (patch: no numeric output changed, no recalculation): `SPORT_STICKERS`, `ownedStickerIds`, `stickerProgress` and `stickerBook` in `content/stickers.ts`. A base sticker needs the first session of its sport; variants follow the practice ladder (blue 10 days, purple 50, black 400). Owned when any rule holds (days or the practice trophy); computed, never stored. Rules in `PROGRESSION.md` §11b2.
- API (additive): `GET /me/stickers` returns `{ owned, progress }` from the stored days per sport and practice trophies. Existing athletes get everything they qualify for at once.
- App: a new Stickers screen (`/stickers`), grouped like the trophy room. Earned stickers are in colour; locked ones are silhouettes with what they still need ("Log one cycling session", "10 more jiu-jitsu days"). Tapping one opens it large. Sports without art are listed under "Art on the way".
- Own profile: a Stickers card. The first time it says "You have N stickers from your training"; after that it announces new ones once, remembered on the device (`ascensis.stickers.seen.v1`).
- Share sheet: earned sport stickers join the Ascensi row after the suggestion, with this session's sport first.
- pt-PT for every new string, including the sport family names that had none.
- Verified: typecheck (engine, API, mobile); engine 435, API 69, mobile 144 tests (5 new engine tests); lint on the changed files. `/me/stickers` against the local API: the test account's run owns `sport_running`. On web at phone width: the book, the profile card with the first-time message, the card opening the book and marking stickers as seen, and picking the Running sticker in the share sheet's Ascensi row and seeing it on the sticker. Sharing was switched on for web temporarily and has been reverted.
- Not verified: iOS and Android, pt-PT on screen, the haptic on tapping a sticker, a variant actually unlocking from real days, and the exported PNG with a sport sticker.
- Not built: "Pin to profile" and "Use in share" from the book (it explains where to use them instead); rarity is stored but not shown. Art is still missing for 23 of 33 sports, including the adaptive sports (see the art brief in the plan).

## 2026-12-11: Share card header no longer covered with a trophy

A session share card with a trophy line pushed its lift sheet and number up over the ASCENSIS logo. With a trophy the number and lift/board sheet now shrink (post: 3 rows, story: 6), and the middle block is clipped with a small top gap so it can never reach the header. Verified: typecheck. Not verified: on a device.

## 2026-12-11: Mascot on the share sticker (sticker plan, phase 1)

- Phase 0 and 1 of [plan/sticker-packs.md](plan/sticker-packs.md). 14 mascot "session vibes" (PR, proud, hyped, determined, wiped out, sore, recovering, coffee first, matcha, hungry, sleepy, lazy day, nervous, hmm), all free: `apps/mobile/assets/stickers/vibes/*.webp`, 384px, no wordmark, 428 KB in total. Made from the raw marketing art with the soft glow cut away.
- Engine: sticker catalogue `content/stickers.ts` (`STICKERS`, `suggestVibe`, `vibeOutcome`). The suggestion goes record → PR, trophy or medal → proud, competition → determined, 90 min or more → wiped out, start before 7:00 → coffee first, yoga, walks and dance → recovering, strength, combat and climbing → determined, everything else → hyped. No progression rule changed, so no version bump.
- Share sheet, Sticker tab: an "Ascensi" row (the mascot's name): "No Ascensi" first, then the suggestion, pre-selected and marked, then the others; three fixed layouts (Peeking, Corner, Beside), remembered on the device. The selected grid tile shows the mascot exactly as it is exported; the copied, saved or shared PNG is the sticker and the mascot together. Story and post cards are unchanged. Only Peeking overlaps the sticker (the mascot's feet on its clear top); Corner and Beside never cover a number.
- `activity_shared` for stickers now sends `mascot` (vibe or `none`), `suggested`, `outcome` (`kept`, `swapped`, `removed`) and `layout`, for the phase 3 check (pass bar in the plan).
- `StickerGrid` uses `tick` from `cycleHaptics` instead of calling `expo-haptics` directly. pt-PT for every new string.
- Verified: typecheck; engine 430, API 69, mobile 144 tests (4 new engine tests); lint on the changed files. Web at phone width against the local API, with image sharing switched on temporarily (reverted): a morning run that unlocked a trophy suggests "proud"; all three layouts on the trophy and Bold stickers; picking another mascot and "No mascot". A first version of Beside covered the number and was fixed.
- Not verified: iOS or Android, the exported PNG and the copy into Instagram, the analytics event reaching PostHog, pt-PT on screen, the tick haptic (web only). The share sheet's grid now shows about one row less, because of the mascot controls.

## 2026-12-11: Duel record on the profile

- The profile header now shows the lifetime record of finished duels against other athletes ("Duels: 3 won · 1 lost · 0 drawn", or "No duels yet") under the belts, on your own profile and on friends' profiles. On your own it opens the duels list. A draw is a completed duel with no winner. Hidden when the athlete keeps recognition private.
- API: `publicSummary.duelRecord` on `GET /players/:id`. Additive; older app builds ignore it and a new app against an old API simply shows nothing. pt-PT strings added.
- Verified: see below. Not verified: on a device or simulator.

## 2026-12-11: No-gi band follows the light theme

- The jiu-jitsu band's no-gi look was near-black in light mode. It is now a cool lavender-grey with dark text and diagonal stripes (still distinct from the cream gi weave); dark mode is unchanged.
- Verified: typecheck. Not verified: on a device or simulator, including how white and black belts read on the new ground.

## 2026-12-11: Seconds in the duration picker for timed sports

- The log screen's duration picker only had seconds for running, swimming and cycling; every other sport was hours and minutes. A new engine flag `preciseDuration` now drives it: running, swimming, cycling, rowing, wheelchair racing, handcycling, para swimming, walking, WOD and CrossFit. Everything else stays hours and minutes (sessions finished from the live timer already kept seconds).
- Additive: the API ignores the flag and durations were already stored in seconds.
- Verified: typecheck. Not verified: on a device or simulator.

## 2026-12-10: Bottom sheets fit the screen

- `ValueSheet` (used by brick legs and Log the week) had no height limit: a leg's sport list pushed the handle, title and Done above the screen. The sheet now stops below the status bar and its contents scroll, with Done pinned at the bottom. Dragging the handle or title down closes it (a short drag springs back).
- Verified: typecheck. Not verified: on a device or simulator.

## 2026-12-10: Cycle calendar grid fix

- The cycle calendar wrapped after six days on iOS (seven `100/7 %` cells rounded past the row width), leaving Sunday empty. The grid is now explicit week rows with `flex: 1` cells.
- Verified: typecheck. Not verified: re-checked on the iOS simulator.

## 2026-12-10: Guild invites for friends

- Leaders and officers can invite friends who are already on Ascensis: "Invite friends" on the guild page opens a list of friends with Invite / Withdraw. The old share button is now "Share" for them (still "Invite" for plain members).
- The friend gets a notification and sees the invite on Guilds (top of the screen) and on the guild page, with Accept / Decline. Accepting joins even an invitation-only guild, with the usual checks (blocks, minor rule, 5 guilds, member cap). The inviter is told when it's accepted. Invites lapse after 14 days; 25 can wait per guild.
- API: new `GuildInvite` table (additive migration `20261210160000_guild_invites`), `GET/POST /guilds/:id/invites`, `DELETE /guilds/:id/invites/:userId`, `POST /guilds/invites/:id/accept|decline`; `invites` on `/guilds/mine`, `myInvite` on the guild detail. Included in the data export. Old app builds ignore the new fields.
- Verified: e2e test in `guilds.e2e-spec.ts` (friends only, roles, notifications, accept into a closed guild, decline, withdraw, lapse); API and app typecheck; pt-PT strings added.
- Checked on web against the local API: leader invites two friends, withdraws one, invitee sees the invite on Guilds and the guild page and accepts into a closed guild. That run found the friend list re-sorting after a tap (the next tap hit another row); it now sorts by name only.
- Review fixes: app builds without the invite panel can accept by joining or asking to join (both accept an open invite); an invite from someone the invitee blocked is hidden on the guild page too; two invites sent at once no longer error. Covered in the e2e test.
- Not verified: the iOS simulator (the shared Metro there had a stale file map); haptics (`saved` on invite/accept, `removed` on withdraw/decline) can't be checked on web.

## 2026-12-10: + menu as an action sheet

- The + button's quick actions (Start live, Log, and Cycle when cycle tracking is on) now open as a card (at most 320pt wide, centred over the + button) of rows above the tab bar, each with a one-line subtitle, over a dimmed screen that closes the menu when tapped. Labels no longer wrap. New strings have pt-PT in `packages/engine/src/i18n/pt.ts`.
- Verified: `pnpm --filter @ascensis/mobile typecheck` passes.
- Choosing an action gives a light selection haptic (`tick` from `cycleHaptics.ts`); opening or closing the menu does not.
- Not verified: not run on a device or in the simulator; the look, the backdrop covering the whole screen above the floating glass bar, the animation and the haptics are unchecked (haptics cannot be checked on web).

## 2026-12-10: cycle, ? walkthrough

- A `?` button in the Cycle header opens a 5-page walkthrough (privacy, logging a day, the agenda, the estimate, protected hard days), same shape as the app introduction. Never opens by itself. EN and pt-PT; new `help` icon.
- Verified: typecheck, lint (0 errors), web build in pt-PT: opens, pages advance, closes on the last button.
- Not verified: iOS/Android (Android back button steps back through pages by design), screen readers.

## 2026-12-10: cycle, hour-by-hour agenda

- The day sheet has two tabs, Day (flow, mood, symptoms, note, as before) and Agenda. The agenda is a chronological list of timed entries (time, mood sticker, symptoms, note) with an "Add entry now" button that starts at the current time, quick times (morning, afternoon, evening) and a one-line summary. The first version was a 06:00 to 23:00 hour grid; it was replaced after review because most rows were empty, tapping a low hour opened the form off screen, and competitors (Daylio, Clue, Flo) use a list with an add action. Entries save on their own.
- Entries can carry a flow too (a period's flow changes through the day); the day's flow is the heaviest of its own and its entries'. New table `CycleEntry` (additive migrations `20261210140000_cycle_entries`, `20261210150000_cycle_entry_flow`), routes `PUT /cycle/entry` and `POST /cycle/entry/delete`; days now carry `entries`. Symptoms in an entry make the day a symptom day (rest protection, check-in, the engine's periods all read the merged logs). Cleared with the day, the wipe, and listed in the data export. Old app builds only see the day-level data.
- Calendar cell shows the day's mood, else the latest entry's mood, and the flower when any entry has symptoms.
- Verified: API typecheck, cycle e2e 17/17 (entries: validation, merge into check-in, edit/delete, other user's entry 404, day clear, export, wipe), app typecheck, lint 0 errors, app tests 144.
- Verified on the web build: both tabs, add-now form on top with the time prefilled, saving an entry, the tab dot. Haptics added (selection ticks, success on save), not felt on a device.
- Review fixes: an entry cannot be logged at a time still to come today (`future_time`, 400; the app also hides later quick times); `GET /cycle/summary` returns the athlete's local `time` (HH:MM) and the app keeps its gap to the phone clock; saving a day keeps its check-in answer; "Clear this day" asks once when the day has agenda entries; the earlier-periods close date is deleted from the device on sign-out and when the feature is turned off; period save and day clear give haptics (not felt on a device, web cannot).
- Not verified: a phone, the native time picker, the copy-from-yesterday idea (not built).

## Mascot reaction stickers replace the reaction emoji (2026-12-09)

- Six lavender-mountain mascot stickers (`apps/mobile/assets/stickers/reactions/*.webp`, 192px, ~8 KB each, 48 KB total) are drawn in `Kudos.tsx` in place of 👏🔥💪❤️🙌😮: the kudos button, the reaction tray (now 40px) and the stacked reaction count. The API still stores the emoji, so the API is unchanged and old builds keep showing emoji; an unknown emoji falls back to text.
- Mascot character sheet: Higgsfield job `88404ed9-9794-440e-840d-597ccb0433d1`. Attach it to keep new mascot art on-model.
- Verified: typecheck, lint, and in the web build against the local API: kudos button, tray and count show the stickers, and a 🔥 reaction saves. Not verified on iOS/Android: the simulator's dev build only loads from Metro on 8081, and that Metro (started with `CI=1`, no file watching) can't see the new sticker files until it is restarted.

## Local dev env: `ascensis-web` launch config was missing `/api/v1`, reality DB had unapplied migrations (2026-12-09)

- `.claude/launch.json`'s `ascensis-web` config set `EXPO_PUBLIC_API_URL`/`EXPO_PUBLIC_REALITY_API_URL`/`PUBLIC_API_URL` to `http://localhost:3334` with no `/api/v1` suffix. `apps/mobile/src/api/client.ts` always expects the suffix (its own fallback default is `http://localhost:3333/api/v1`), so every request from a web preview started via that config 404'd — sign-up included. Fixed by appending `/api/v1` to all three, matching `apps/mobile/.env`'s convention. This also explains an unrelated session's window that couldn't log in either; it wasn't a stale build, just this.
- Separately, the local reality/shared Postgres database (`ascensis`) was missing migrations up to `20261208170000_cycle_tracking`, including the one adding `User.emailVerifiedAt`/`emailVerificationRequired` — `dev-edition.ts` runs `prisma migrate deploy` on every start, so this should self-heal, but an already-running instance from before those migrations existed wouldn't pick it up without a restart. Ran it manually once to unblock testing; no code change.
- This confirmed the "brick" entry below's manual pass could actually run — see that entry for what it found.

## Brick (multi-sport) sessions: two bugs fixed, full sport list, same fields as single logging (2026-12-09)

- Fixed two bugs found in audit: the "legs happen on the same day" check compared raw ISO date slices (not the athlete's local date, like every other date check in the service) and only rejected 3+ distinct days instead of 2+; and `brick.tsx`'s leg-type picker offered Walking/hiking even though the server rejected any brick containing a non-`isTraining` leg, so picking it always 422'd. Both the server check (`activities.service.ts`'s `createBatch`) and the mobile leg picker now use one rule, `xpPerMinute > 0` (any real sport/workout, never sleep/meals/water/habits/steps), so they can't drift apart again.
- `brick.tsx` offered only 7 hardcoded sports with duration + distance only. It now offers every eligible sport (same category/search picker as `/log` and `week.tsx`, via the shared `ACTIVITY_GROUPS`/`matchesQuery` in `lib/activityPicker.ts`) and the same per-type fields the single-event screen offers (sets, BJJ, heart rate, elevation, power, rounds, effort…) through the shared `ActivityFieldsEditor` (`components/session/ActivityFields.tsx`) that `week.tsx` already uses — each leg keeps its own compact time/distance tile (unchanged) with the richer fields added below it. Tagging, photo, splits and live-GPS stay single-event-only, same as "log the week" — the batch endpoint doesn't accept them and none fit a batch of legs.
- No backend/schema changes beyond the two bug fixes: the batch endpoint's `metrics` already accepted the full `metricsSchema`.
- Added regression tests for both bugs plus the richer fields: a brick with a walking leg (was always rejected before the fix), a brick whose two legs are a day apart (was silently accepted before the fix — the old check only rejected 3+ distinct days), and a brick leg's sets round-tripping through storage.
- Verified: `pnpm --filter @ascensis/api test:e2e test/track-a.e2e-spec.ts` (36/36 passing, including the 3 new tests) and `pnpm --filter @ascensis/mobile typecheck`/`lint` pass clean.
- Also verified manually, once the env issue above was fixed: registered a test account through the actual brick screen in a web preview, confirmed the leg sheet now lists every eligible sport (walking included) grouped and searchable, picked Walking/hiking for a leg and watched its field switch to Elevation gain. The wheel-style duration picker (shared with the single-event screen, untouched by this change) wasn't reliably drivable by browser automation, so the actual submission was done via the same logged-in session's real auth token directly against the running API: a walking + bodyweight-training(sets) + BJJ brick came back 201 with one shared `sessionGroupId`, and the sets/BJJ data was confirmed present in the database, not just the response body. A second brick with legs 29 hours apart was correctly rejected, `422 brick_invalid`. Test accounts and activities were deleted afterward. Not actually driven through the duration wheel picker by hand — worth a quick manual check that typing a leg's time in the real app works, though nothing about this change touches that picker.

## Log the week: full sport list, same fields as single logging, row cap + duplicate pre-check (2026-12-09)

- "Log the week" ([`week.tsx`](../apps/mobile/src/app/(app)/log/week.tsx)) was limited to a handful of timed, non-lifestyle sports, and each row only had duration + distance. It now offers every activity type (the same category/search picker as `/log`, via the newly exported `GROUPS` from `log/index.tsx`) and the same per-type metric inputs the single-event screen offers — heart rate, elevation, power, rounds, steps, sets, BJJ, label, sleep quality, meals, water, effort — through a new shared, controlled component, `ActivityFieldsEditor` (`components/session/ActivityFields.tsx`), reusing the existing `SetsEditor`/`BjjEditor`/`NumberField`/`Chip` widgets rather than re-implementing them. `EntryCard` gained an opt-in `hideDurationGrid` prop so `week.tsx` can render its own duration field plus the new editor instead of the built-in time/distance tile grid; `brick.tsx` and `detected.tsx` are unaffected (prop defaults to `false`).
- Per-row readiness ("ready"/"N of M ready") no longer assumes every type needs a duration — it mirrors the engine's own minimal-content rules (`validate.ts`'s `empty_session`/`empty_nutrition_log`/`empty_hydration_log`/`habit_without_label`) via `metricsHaveContent`.
- Added a client-side cap of 21 rows (matching `batchActivitiesSchema.items.max(21)`), disabling "Add a session" and "Same again" at the cap with a note.
- Added a client-side duplicate pre-check: rows with the same sport, day and time-of-day slot are flagged and block submit with a message, ahead of the server's own 36h-window duplicate check.
- No backend/schema changes: the batch endpoint's `metrics` was already the full `metricsSchema`, and sleep, photo, live GPS recording, friend tagging, coach workouts and saved routes stay single-event-only (already excluded from the batch schema, and not offered in the new editor either).
- Verified: `pnpm --filter @ascensis/mobile typecheck` and `lint` pass clean (no new warnings). Not verified in a running app: this session couldn't get an isolated preview — the mobile project's Expo dev server was already running for this directory from another session/window (Expo's CLI refuses a second instance per project path regardless of `--port`), and the one already running pointed at the production API per `apps/mobile/.env`, so no test data was submitted through it. Worth a manual pass in the app: open "Log the week", add a strength-training row (sets editor), a nutrition row (meals/water, no duration required), try exceeding 21 rows, create two identical rows (same sport/day/time) and confirm the duplicate warning, then submit a mixed week.

## Live activity: sport-aware second line, not always "SETS" (2026-12-09)

- The live activity/widget/notification (iOS Live Activity, iOS home widget, Android widget, Android foreground-service notification) always showed `{count} SETS`, even for sports that have no sets — a run showed "0 SETS". `setCount`/`setsLabel` is replaced everywhere with a single `metricLabel?: string`, already formatted and localized by the caller: "3 SETS" for `SET_TYPES` (strength_training, wod, crossfit, bodyweight_training, core_training, seated_strength), "5 ROUNDS" for round-based sports (the same `roundsSession` sports the live screen already tracks rounds for), the formatted distance (e.g. "4.2 km") for GPS/watch-tracked sports, and omitted entirely (no second line, no "0 X") for sports with no secondary metric (yoga, stretching, mobility…).
- Computed once in `start.tsx`'s existing push effect, reusing its own `setSession`/`roundsSession`/`distanceSession`/`liveDistanceKm` — no new sport-matching logic duplicated.
- Threaded through the whole Android native path too: `AscensisActivityModule.kt`'s bridge functions and `ActivityForegroundService.kt` now take a `metricLabel: String` instead of `setCount: Int`; the notification's content text and the Live Update short-critical-text both use it, falling back to a plain "Return to session" / "Voltar à sessão" when blank.
- Verified on a Pixel 8 emulator: a run shows "4.2 km • Return to session" and a yoga session shows "Return to session" with no stray "0 SETS" line, in both the expanded notification and the compact Live Update progress bar.
- Verified on an iPhone 17 Pro simulator (iOS 26): the lock-screen Live Activity shows "RUN" with "4.2 km" as the second line, "YOGA" with no second line, and "CROSSFIT" with "4 SETS".
- Audited all 44 sports in `packages/engine/src/config/activities.ts` against `SET_TYPES`/`roundsSession`/`distanceSession`: found `crossfit` missing from `SET_TYPES` even though it has the exact same fields (`sets`, `rounds`, …) as `wod` — it was falling through to the rounds branch and would have shown "X ROUNDS" instead of "X SETS". Added it to `SET_TYPES`. Every other sport lands in the bucket its `fields` array implies (sets/rounds/distance/none). Not verified: the rounds path specifically on a device (read-verified only, via a direct-call smoke test rather than a real in-app session with actual rounds logged).
- Fixed the iOS Live Activity's logo, previously an SF Symbol mountain placeholder with a comment claiming ActivityKit "cannot reliably load file-backed images." Root-caused instead of accepted: `expo-widgets`' native `Image` view resolves `uiImage` with `URL(string:)`, but `expo-widgets`' `widgetsDirectory` returns a bare filesystem path (no `file://` scheme), so the load silently failed; separately, `uiImage` docs warn it reads synchronously on the main thread, and the source icon was an undecoded, unresized 1024×1024 PNG with no `resizable()`/`frame()` modifier, which could overrun the Live Activity's tight render budget on its own. Fixed both: `liveActivity.ios.ts` now pre-shrinks the icon to 54×54 (`@3x` of the 18pt it's shown at) with `expo-image-manipulator` before copying it to the shared widget directory, and returns a `file://`-prefixed URI; `activity.ios.tsx` applies `resizable()` + `frame({ width: 18, height: 18 })` to the image. Verified on a simulator: the real app icon now renders correctly in the Live Activity, both with and without a second metric line.
- Found and fixed a second, more serious gap while checking "did everything on iOS get updated": the iOS home-screen widget (`activity.home.ios.tsx`) was never wired to receive live session data at all — it was registered once via `createWidget(...)` with a static placeholder and nothing ever called `updateSnapshot` on it, unlike Android's `activity.android.tsx`, which already does. So on iOS, `logoUri` (and `activityName`/`metricLabel`/etc.) were always the frozen defaults, regardless of this icon fix. Added `startActivityWidget`/`updateActivityWidget`/`endActivityWidget` to `activity.home.ios.tsx` (calling `Widget.updateSnapshot`, mirroring Android's existing pattern) and wired `liveActivity.ios.ts` to push to both the Live Activity and the home widget on start/update/end. Also applied the same `resizable()`/`frame()` fix to its `Image`. Typechecked and rebuilt clean; the underlying image-loading fix is confirmed working via the Live Activity, and the `updateSnapshot` wiring mirrors Android's verified pattern exactly, but the home-screen widget itself was not visually re-confirmed on the simulator — its home-screen "jiggle mode" (to add/view a widget) did not reliably respond to synthetic long-press events in the simulator tooling. Worth a one-time manual check on a real device or by hand in the simulator.

## Android foreground-service notification: ProgressStyle Live Update (2026-12-09)

- `ActivityForegroundService.kt` now styles its ongoing session notification with `NotificationCompat.ProgressStyle` (an indeterminate gold segment, since a session has no fixed target) and requests Live Update promotion (`setRequestPromotedOngoing(true)`, `setShortCriticalText`) — Android 16's closest equivalent to an iOS Live Activity. Both are compat-safe no-ops below API 36; the app targets 36 already (compileSdk 37, minSdk 26), so no SDK bump was needed.
- New string `ascensis_activity_short_critical_text` (en/pt) for the compact chip label.
- Fixed in passing: `android/` (gitignored, regenerated only on `expo prebuild`) had stale launcher-icon mipmaps from before the Dec 4 icon redesign — the app icon and the widget picker's default preview were still showing the old purple-runner artwork. Ran `expo prebuild -p android --clean` to rebake the current logo.
- Verified on a Pixel 8 (API 36) emulator: foreground service starts, notification posts (after granting `POST_NOTIFICATIONS`, which a real device prompts for) with the chronometer, bold text hierarchy and the new gold `ProgressStyle` bar rendering correctly; app icon and widget-picker icon now match the current logo.
- Not verified: the promoted status-bar "Live Update" chip itself never appeared in this emulator (checked both app-level and system-wide notification settings — no toggle for it either) — likely a staged rollout or SystemUI gap in this emulator image rather than a bug in the call, since it's a documented no-op-if-unsupported API, but this needs confirming on a real Android 16 device.

## Android live widget: dark palette, fixed start time (2026-12-09)

- The Android home-screen widget (`activity.android.tsx`) switched from a light lavender card to the app's dark palette (`#0B0D14` fill, gold `#F2C97F` live label, bold weights), with a hairline border (`#262A36`) so it stays legible on dark wallpapers too — it no longer looks like a different app from the iOS widget/Live Activity.
- The frozen "elapsed since snapshot" clock (which looked stuck, since widget snapshots don't tick) was replaced with a translated, pre-formatted start time ("Started 14:32"), computed in `liveActivity.android.ts` and passed in as `startedAtLabel` — the widget itself still cannot format or translate, per `expo-widgets`' `'widget'` serialisation.
- New string `'Started {0}'` added to `packages/engine/src/i18n/pt.ts`.
- Verified on a Pixel 8 emulator: the foreground-service/widget code path runs end-to-end with no crashes; the dark palette, border and icon are confirmed via the (now also device-verified) foreground-service notification above, which shares the same colors. The home-screen widget instance itself was not separately placed and screenshotted — dragging it onto the emulator home screen could not be automated via `adb input`/`draganddrop` (the launcher's long-press-then-drag gesture isn't satisfied by a single synthetic swipe), and escalating to full computer-use control for one drag wasn't worth a fresh macOS Accessibility/Screen Recording grant.

## Ascensis look for emails (2026-12-08)

- All six account emails (verify, reset, coach invite, new sign-in, password changed, wrong passwords) now use the app's night palette: night-navy ground and card, the gold emblem over the spaced ASCENSIS wordmark, a short gold trail mark, a gold label above the heading (Account / Security notice / Coach), a gold button, and "When / Device" shown as a panel instead of loose lines. Declared dark-only (`color-scheme: dark`) so clients that recolour light emails leave it alone. Same plain-text version, same content; one new pt-PT string ("Security notice").
- The emblem is a 112 px gold PNG (mail clients don't show SVG), kept in `common/brand-assets.ts` and served at `GET /api/v1/brand/email-logo.png` (public, cached a week, `Cross-Origin-Resource-Policy: cross-origin`). If images are blocked, the wordmark still shows. Additive: old app builds are unaffected.
- Verified: typecheck, lint (no new warnings), API and engine unit tests (new template tests), auth and coach e2e (new logo endpoint test); all six emails rendered in EN and pt-PT and checked in a browser at desktop and 375 px.
- Not verified: real delivery and how Gmail, Outlook and Apple Mail draw it (Outlook desktop ignores rounded corners; Gmail's dark mode may still shift colours slightly); the logo loading from the production URL.

## Cycle: log a period in one go (2026-12-10)

From a user who could not record when her last period began and ended, and had to log each day by hand.
- API: `PUT /cycle/period { start, end?, flow? }` (see API.md): one write and one recalculation for the range; existing period days keep their flow, symptoms and notes untouched.
- App: "Log a period" sheet (first day, optional last day, flow) under the calendar, and a "When was your last period?" card on the cycle screen until a cycle length exists (so right after turning it on). EN + pt-PT.
- Verified: typecheck, lint, app unit tests, cycle integration tests 14/14 (new one for ranges, merging, limits). Not verified: the sheet on screen or a device, pt-PT on screen, date picker behaviour on Android.
- Not built: time of day, pain level, custom symptoms. Waiting to ask her what "time" means.

### Follow-up: seen on the web build, plus mood (same day)
- Checked on the web build against a local API (Metro on 8081 was serving a stale bundle, `CI=1` has no file watching): the "When was your last period?" card, the Log a period sheet (Dec 2-6 saved in one tap and shaded on the calendar), the day sheet. Fixed: the card kept asking "when was your last period?" after one was logged; it now says "Add earlier periods" (`periodsLogged` in the summary).
- **Mood** per day: `CycleDay.mood` (additive migration `20261210130000_cycle_mood`), `happy | calm | tired | low | irritable | anxious`, validated like the other enums, in the export. A mood alone is a logged day but not a symptom day: no rest protection, no check-in. A save without `mood` keeps the day's mood (older builds). `CYCLE_MOODS` in the engine.
- The mascot had no moods, so six were generated on-model (Higgsfield seedream_5_5 from the character sheet job `88404ed9-9794-440e-840d-597ccb0433d1`, transparent background): `apps/mobile/assets/stickers/moods/*.webp`, 192px, ~9 KB each. The anxious one was regenerated once to get the white sticker border. The day sheet shows them as a "Your mood" row; the calendar shows the day's mood sticker in its cell. EN + pt-PT labels.
- "About this estimate" now says how many periods are still to log (`periodsToEstimate` in the summary, engine `periodsToEstimate`; EN + pt-PT, seen on the web build in pt-PT). Fixed: the "Add earlier periods" card had no space below it and touched the check-in card.
- Calendar **swipe**: drag left for the next month, right for the previous (also the arrows). The grid follows the finger a little and springs back; the new month fades in from the side it came from; skipped with reduced motion. A drag only counts once it is clearly sideways, so the page still scrolls.
- **Closable cards**: the "Add earlier periods" card and the "How are you feeling today?" card have an X. The first stays away 14 days (only the closing date is stored on the device) and returns while there are still too few periods; "Log a period" under the calendar always works. The check-in card is hidden for that day only, in memory (never on the device, it would say which days had symptoms), and returns on the next symptom day, after a restart, or as soon as she logs or answers anything.
- Verified: typecheck, lint, app tests 144, engine tests 426, cycle integration tests 15/15 (new: mood stored, kept when omitted, rejected when unknown, cleared with the day, in the export), and on screen: picking Tired saved and showed on the calendar. Not verified: pt-PT on screen, iOS and Android, Android date picker, the Home check-in card.

## Cycle: dates out of URLs (2026-12-10)

- The app now sends cycle dates in the request body (`POST /cycle/days/search`, `PUT /cycle/day`, `POST /cycle/day/delete`), so no date or date range is in a path or query string for Coolify's proxy, a CDN or any access log to record. The old URL routes stay (additive) for app builds released before this; **until those builds fade, their requests still put dates in URLs**. Retire the legacy routes then.
- Not done: checking Coolify/Traefik access-log settings (the proxy still logs method, path and IP of every `/cycle/*` call; knowing someone calls cycle routes is itself a signal, so consider excluding `/api/v1/cycle` from the access log). Nothing was changed in infrastructure.
- Verified: typecheck, lint, app unit tests, cycle integration tests (see result below). Not verified on a device or against an old build.

## Cycle: overdue estimate (2026-12-10)

- Engine `estimateOverdueDays`; `GET /cycle/summary` gains `overdueDays` (additive, null when not late or a period is under way). The cycle banner then says the estimate ended on its last day and asks to log the period if it started; no "late" alarm, no diagnosis. The 09:00 reminder is unchanged (nothing is scheduled once the window is past).
- Verified: typecheck, engine tests (425, 3 new), app unit tests (144). Not verified: the banner on screen, pt-PT wording, API integration test for `overdueDays`.

## Cycle tracking (2026-12-08, engine 1.9.0)

From [plan/cycle-tracking.md](plan/cycle-tracking.md), phases 1–6. Opt-in, for anyone, never part of onboarding.
- **Engine** (`cycle/cycle.ts`, `lifestyle/protected.ts`): periods, cycle lengths, next-period estimate with confidence, check-in, gentle-quest choice, personal insight, cycle-gap note. A generic `protectedDates` input: protected days count as rest for Recovery Habits and lower `active_days` quest targets in proportion (windows of 7+ days). New `gentle` quest category (4 quests, 0 XP). PROGRESSION.md updated.
- **API** (`modules/cycle`): `CycleSettings` and `CycleDay` tables (additive migration, cascade on account delete), endpoints in API.md, versioned consent (`consent.ts`), export includes cycle data. Leak prevention: cycle routes log the route pattern rather than the path, Sentry drops cycle breadcrumbs and transactions and scrubs cycle events, errors become a generic `cycle_error` (only the error class and Prisma code are logged), no analytics events. Friends never see gentle quests; protected days look like ordinary rest days. Privacy policy (EN + PT) updated.
- **App**: consent screen, month calendar with day sheet (flow, symptoms, note), estimate and insight, settings (context, reminder, turn off with keep-or-delete, delete all), today card with "How are you feeling today?" on period and symptom days, gentle quest above the daily set, one local reminder at 09:00 on the estimate window start (cancelled on sign-out). Cycle data is never persisted to the offline cache and never mentioned in Sentry breadcrumbs or analytics. EN + pt-PT.
- **Phase 6** (cycle-gap note) is built but off: `CYCLE_GAP_NOTE_ENABLED=false` by default. Its wording needs André's sign-off (and ideally a doctor's) before turning it on in Coolify.
- Decisions (plan defaults unless stated):
  - Added a `checkIn` column to `CycleDay` for phase 4 (not in the plan's schema).
  - Recalculations from cycle writes use a new trigger, `rest_days_updated` (labelled in History without saying why).
  - The check-in card is hidden after a choice until the next period that starts more than 7 days later, and for at most 35 days.
  - The `active_days` adjustment is proportional and only for windows of 7 days or more; daily quests are unchanged.
  - Protection only prevents a loss in Recovery Habits: it never adds recovery credit. The plan's principle 3 ("never punish") is met; nothing is rewarded for being on a period.
  - Gentle quests come in a new `gentle` field of `GET /quests`. Old app builds ignore it, so they never show a gentle quest (they do get the protection).
  - "Today" for the API uses the profile's `utcOffsetMinutes`, as elsewhere.
  - Gentle quests are completed automatically (0 XP, no event or push) and are excluded from reminders and friends' "who finished" lists.
- Verified: typecheck, lint (mobile: 38 warnings, unchanged), unit tests (engine 422 incl. 24 new cycle tests, API 66, app 139), API integration tests incl. 11 new in `cycle.e2e-spec.ts` (off by default, consent and outdated consent, strict validation and empty-row cleanup, per-athlete isolation, turn off keep or delete, wipe and export, timezone and calendar days, estimate after edits, gentle quest kept private and out of the daily set, neutral recalculation label with nothing visible to a friend). The log and Sentry scrubbing is checked by reading the code, not by a test; full integration suite 391/392, the one failure being the known sport hub hybrid view (the known evening-reminder failure passed this run). The migration matches the schema. On the web build against a local API: consent, calendar, logging a period, the dashed estimate window, check-in card, gentle quest shown apart from the daily set ("0 of 3").
- Code review fixes (same day): only gentle quests are completed without a claim (a staff 0 XP quest with an achievement still goes through the claim); protected days are loaded back to a month before the earliest re-evaluated day, so editing an old activity cannot revoke a quest that protection helped complete; switching the check-in away from "Gentle movement" removes the unfinished gentle quest; the app drops Sentry performance transactions and spans for cycle screens and API calls. Rechecked: typecheck, lint, unit tests, integration 390/392 (sport hub as before; the evening-reminder test is flaky with and without these changes). The old-activity case has no automated test.
- Look (same day): the cycle screens (calendar, log sheet, consent) have their own soft rose palette and small illustrations (a woman avatar with a flower, blossoms, hearts) in `components/cycle/Blossom.tsx`, light and dark. The Home check-in card keeps the neutral look so a glance at the phone gives nothing away. The feature is still offered to anyone. Seen on the web build only.
- UX pass (same day), so the feature is easy to find and no screen is a long scroll:
  - Discovery: a one-time "New: cycle tracking" card on Home ("Take a look" / "Not now", dismissed for good once either is tapped). Once the feature is on, the "+" menu gets a third choice, "Cycle", that opens the calendar.
  - Not offered to a profile set to male (`cycleOffered` and `useCycleBlocked` in `CycleCards.tsx`): no invite, no Home cycle card, no "+" shortcut, no Settings search entry, no Training preferences section, and the cycle screens (consent, calendar, settings) send the athlete back to Home. The API refuses to turn it on for a male profile (403 `cycle_not_offered`, also for old app builds). A profile that turned it on before being set to male can still open it, turn it off and delete the data. New integration test for this; the cycle suite now sets its athletes to female, since test athletes onboard as male. Not seen on screen with a male profile.
  - Cycle screen: a short status strip, the check-in, the calendar with "Log today", and a folded "About this estimate" section (confidence, cycle lengths, insight). Settings moved to their own screen behind the gear: context, reminder, turn off, delete all.
  - Consent: four one-line points, each opening to its full text, with the legal line and "Turn on" pinned at the bottom.
  - Log sheet: the note field stays folded behind "Add a note" until it's needed.
  - Copy fix: an estimate needs three logged periods, not two.
  - Screenshots in `docs/screenshots/cycle-tracking/ux/`.
  - Verified: typecheck, lint, app unit tests (139), and every step on the web build with a female profile.
- Second review (same day), six fixes:
  - Gentle quests no longer count toward the "complete N quests" achievements.
  - The log sheet loads the day it opens before showing the form. Before, a tap while the month was still loading, or "Log today" while another month was shown, opened an empty form whose save replaced the day's log.
  - The check-in reminder is left alone while the summary is not loaded (launch, offline, an error); only "off" or "no estimate" cancels it.
  - App crash reports raised on a cycle screen keep only the error type: no route, tags, context, breadcrumbs or message (`lib/cyclePrivacy.ts`, as the API already did).
  - Gentle quests are left out of the quests saved in the on-device offline copy.
  - pt-PT for the `cycle_not_offered` message.
  - Verified: typecheck, lint (mobile 38 warnings, unchanged), unit tests (engine 422, API 69, app 144 incl. 5 new for the privacy helpers), cycle integration tests 12/12. Not covered by a test: the achievement count, the reminder change and the log sheet loading (none seen on screen).
- Not verified: iOS and Android UI, local reminders on a device, notification tap opening the calendar, the gap-note copy (flag off), the Coolify env value, pt-PT on screen. Engine 1.9.0 recalculates every athlete on their next visit; with no cycle data the numbers don't change.

## Sign-in hardening (2026-12-08)

From the auth audit ([plan/auth-security-audit.md](plan/auth-security-audit.md), steps 0 and 1).
- Argon2 hashing is capped at 4 at once per instance (64 may wait; past that 503 `AUTH_BUSY` with `Retry-After`), so a burst of sign-ins cannot use gigabytes of memory. `src/common/argon.ts`.
- Sign-in slow-down (new `LoginThrottle` table, additive migration), answering 429 `LOGIN_THROTTLED` without checking the password: 5 wrong passwords for an email from one IP pause that email from that IP for 1, 5, then 15 minutes; 50 wrong passwords for an email from any mix of IPs pause it everywhere for 15 minutes. Counting per email + IP means an attacker cannot cheaply lock the owner out; IPv6 is counted per /64. Residual risk: someone with several IPs can still pause an email everywhere with ~200 wrong passwords an hour; people already signed in are not affected, and a reset clears it. Unknown emails are counted the same way. A correct password ends that IP's streak; a password reset clears all of them. Never a hard lock.
- Security emails to verified addresses (EN + pt-PT): every password sign-in (except within 10 min of sign-up), password changed or reset, and "several wrong passwords" (at most once a day).
- Reset and verification emails capped at 3 per account per hour. `resend-verification` then answers `limited: true`; the app says to wait an hour (old builds show their generic "try again" text).
- `TRUST_PROXY_HOPS=1` (the default) matches DEPLOYMENT.md (Traefik only). The value set in Coolify was not checked.
- Verified: typecheck, lint, engine / API / mobile unit tests, API e2e suite (new auth tests for the pause, unknown emails and both mail caps); migration matches the schema. `sports.e2e-spec` "builds running and hybrid views" fails with and without this change.
- Known gaps: the mail cap counts tokens already created, so simultaneous reset requests can slip past it by one or two. `scripts/send-email.ts` reset emails also count toward the cap.
- Not verified: real email delivery and how the new emails look in mail clients; behaviour under real load; on a device. "New sign-in" can't tell devices apart (no device id), so it fires on every password sign-in; sessions last 30 days, so that should be rare.

## Faster health sync on opening the app (2026-12-08)

- Opening the app now syncs Apple Health / Health Connect when the last sync is over 2 minutes old (was 30). Support tickets: a workout started with the watch's own app did not show when the athlete opened Ascensis right after. The 12-hour background task is unchanged. JS only.
- Verified: mobile typecheck and tests. Not verified on a device; cause inferred from code, not from a ticket's logs.

## Troubleshoot screen (2026-12-08)

- New Settings → Help → "Something not working?" (`/settings/troubleshoot`, also in settings search). Sections: missing workouts (connection status, last sync and error, workouts waiting for review, "Sync now", a 30-day "Check what's there", links to the Android watch helper and result reviews), unsaved changes (outbox with send and discard), notification and location permissions, and "Still stuck?" (copies app version, build, update id, device, account id, health and outbox state for support; opens the support page).
- Apple Health now has `check()` (last 30 days of workouts and their sources). HealthKit never reports read access, so an empty result says "none, or access is off".
- pt-PT strings added to `packages/engine/src/i18n/pt.ts`.
- Verified: mobile typecheck, lint (no new warnings) and tests, engine tests. Not verified on a device: the screen layout, the iOS check, clipboard and update id.

## Health Connect settings crash fix (2026-12-08)

- Fixes Sentry ASCENSIS-MOBILE-6: `ActivityNotFoundException` for `ACTION_HEALTH_CONNECT_SETTINGS` (Android 13, Health Connect app not installed). `healthProvider.openSettings()` now checks `getSdkStatus()` first and opens the Health Connect Play Store page when it is not available, instead of crashing. Covers every "Open Health Connect" / "Review access" button. JS only, so it can ship over the air.
- Verified: mobile typecheck and tests pass. Not verified on a device without Health Connect.

## Trophy room sport sections and profile count (2026-12-08)

- The trophy room splits sport trophies (practice and signature ladders) out of "Craft" into Endurance, Strength and conditioning, Combat sports, Team sports, Racket sports, Outdoor and board sports, Dance and mobility, Multi-sport (`SPORT_SECTIONS`, `sportSectionOf` in the engine). The shelf sticker and detail pill use the same sections. pt-PT added.
- The profile's "N trophies earned" (and the total) now counts as the room does: every earned trophy, a tiered ladder once. Before it left out all practice and signature trophies (showed 4 where the room showed 13).
- Performance: the earned count is one `COUNT(DISTINCT …)` in Postgres on the `UserAchievement` primary key (no key list loaded); the catalogue total is cached in memory for 10 minutes (`social/trophyCounts.ts`).
- Hours trophies wear a small gold clock mark so they read apart from the practice ladder of the same sport (same emblem).
- `achievementsTotal` in the journey summary now counts tiles (~135, was 47 without sport trophies). The app does not display it.
- Verified in the simulator: Team sports section with Pitch Hours, profile shows 13 (from the SQL count), clock mark on Mat Flow and Wall Hours. Typecheck, lint, unit tests (engine 398 incl. new `sportSectionOf` tests, API 63, app 139) pass; API integration 374/376, the same two failures as before (reminders, sport hub hybrid view).
- Verified after: a friend sees the same count and total (new integration test in `signature-trophies.e2e-spec.ts`); pt-PT on screen ("13 troféus conquistados", "Desportos coletivos", "Horas de Dojo: Bronze").

## Hours ladders for every sport (2026-12-08, engine 1.8.0)

- 19 new signature ladders (`sig_T1`…`sig_Q1`, 10/50/150/400 hours) for the sport families that had no sport trophy: team, racket, karate and striking, climbing, surfing, snow, dance, mobility and yoga, seated strength, and the para team sports. Art reuses each sport's emblem on the tier rim. Backfilled quietly by the upgrade recalculation.
- Verified: engine tests (55 IDs, hours counting), typecheck, lint, app tests.
- Not verified: on-screen art in the trophy room; production seed (runs on deploy).

## Per-sport trophy check and WOD fixes (2026-12-08, engine 1.7.0)

- WODs logged under a benchmark name (Fran, Murph…) now count toward H2 Benchmark Hunter. New H3 "WOD Logbook" ladder (10/50/150/400 WODs). A session card shows only the top tier of each ladder (`topTiers`).
- Verified: a first-session mock of every activity type through the API. Sport trophies on a first session: wod, crossfit, strength, bodyweight, running, cycling, swimming, wheelchair racing, handcycling, para swimming. Every other sport (team, racket, combat, climbing, snow/water, dance, yoga, para team sports, walking, rowing under 100 km, core, HIIT, mobility) only gets "First Step": no trophy ladder of its own exists yet.
- Not verified: seated_strength, sleep, nutrition and hydration (the mock payloads were invalid; these give no sport trophies by design).

## Trophies on share cards and stickers (2026-12-08)

- A session that unlocked trophies shows the top one on its share card: as a line with a small medal above the details, on both story and post (a large medal under the number pushed the number into the header). Order follows `trophyWeight`.
- Three trophy stickers: **Trophy** (the medal, name and what it took), **Trophy shelf** (the earned trophies of the shared trophy's trophy-room section, or every trophy the session unlocked, up to nine, with `got/of`), **One medal** (just the medal and its name; a "Choose the trophy" row on the share sheet picks which).
- The trophy room's detail has Share on your own earned trophies: a trophy card (story/post) plus the three stickers. The sheet title reads "Share your trophy".
- API: sport trophies that the history before the triggering session already met are granted quietly and not credited to that session (before, the first run after the upgrade claimed all of them, e.g. "First Half Marathon +29 more").
- Celebration popup: tiered trophies (Road Miles: Bronze, Quick Five: Bronze…) now show their rim-and-emblem medal instead of the plain cup icon.
- Verified: typecheck, lint (0 errors), engine 393, API 63, mobile 139 tests; in the simulator, story/post/sticker for a 21.2 km run, trophy room share with shelf and one-medal stickers and the picker; the quiet re-grant against the local API (6 trophies regranted, none credited to the new run).
- Review follow-ups (same day): e2e test `signature-trophies.e2e-spec.ts` (a session's trophies, biggest first; history-met trophies granted quietly and not credited). `Character.trophyKey` (additive migration `20261208120000_character_trophy_key`) holds the best sport trophy, set on every recalculation; player cards read it instead of loading every trophy (null until the athlete's next recalculation, so the trophy badge falls back to the profile badge until then). Earned challenge medals and badges can be shared too (card eyebrow "Challenge completed" / "Badge earned", shelf of that section). The trophy room counts a tiered trophy as one tile, as the sections show it. Not verified on screen: a challenge medal share (the demo athlete has none) and the celebration popup's tiered art.
- Not verified: pasting a copied sticker into Instagram; pt-PT rendering of the new strings. E2E: 374/376; the 2 failures (reminders, sport hub hybrid view) were already failing before this work. Sessions logged before this change keep whatever trophies their run stored.

## Signature sport trophies and the trophy badge (2026-12-08)

- **Changed.** The 35 signature trophies painted on 4 December are now real trophies (engine 1.5.0 → 1.6.0, `content/signature.ts`, `docs/PROGRESSION.md` section 11c): 123 achievements (`sig_<ID>` and `sig_<ID>_<tier>`), 0 XP, backfilled quietly. The API computes the metrics from logged sessions plus benchmark tests. The app draws R1–R4 as complete medals and the rest as emblem on tier rim, and groups each ladder into one card or tile (`ladderOf` in `practiceArt.ts`). pt-PT is generated with the definitions.
- **Profile badges.** The app now uses the medal-style re-renders in `assets/badges/profile/` (all except Strategist, which has none). New badge kind `trophy`: the athlete's best signature trophy (API `trophyKey` on the player card) can be chosen as the badge on their photo. Older app builds receive `featuredBadge: 'trophy'` and fall back to the profile badge.
- **Verified.** Engine tests (new `signature.test.ts`, 393 pass), API and app unit tests, typecheck, lint (no errors). API e2e: 372/374; the two failures (reminders, sport hub hybrid view) predate this change.
- **Not verified:** nothing was looked at on a device or simulator: the medals, ladder cards, the trophy badge picker and the backfill on real data. The seed was not run against production (run it on deploy so the definitions exist). No e2e test covers the trophy badge or a signature unlock. Signature unlocks outside a backfill get the generic celebration (`Celebration.tsx` only knows single-image art, so only R1–R4 show their medal there). There is no per-sport trophy shelf inside sport hubs yet.

## Goals tab: shorter, "More" removed (2026-12-08)

- Removed the world banner and the "More" section. Achievements were already on the Character tab (Trophy room, next trophies), so their tile was dropped. Challenges now show as a one-line row near the top when any are active or invited, otherwise as a row in "Together".
- Active events now sit at the top, above the switcher. "Claim all" is now a single row instead of a card. The weekly stamp card moved from Daily to Weekly. Claimed dailies fold into one tappable "N claimed today" line. "With a friend" and "Shared goals" are now one "Together" section, and "Join a guild" is a one-line row.
- Not done: Lifetime milestones still have their own tab (merging them into Achievements needs claim handling on that screen). The guild invite still shows on every visit.
- Compact goal cards (`compact` prop on `QuestCard` and `CollectiveQuestCard`, used only on this tab): each card shows its title, XP, progress and main action. Tapping the title row shows the description, objective, quote and Swap. Friends who finished the goal stay visible on the collapsed card. The weekly carousel and Home keep the full cards.
- App only, no API change. New pt-PT strings are in `packages/engine/src/i18n/pt.ts`. Verified: mobile typecheck and lint (0 errors), engine tests 388 and mobile tests 138 pass, engine rebuilt. Checked in the iOS Simulator against the local API: the 3 dailies fit on one screen, the whole Daily view takes about one swipe, and tap-to-expand works. Not seen: the Weekly tab, claimed-goal folding, Claim all, and pinned events (none existed on the test account).

## Social tab: Today card and Friends / Compete / Play (2026-12-08)

- The Social tab was 8 stacked blocks. It now opens with one **Today** card (the most pressing thing: a friend request, rivalry or challenge invite, tagged workout, a friend's puzzle dare, then softer prompts: a rival ahead of you, a friend's session to give kudos on), above a **Friends / Compete / Play** switcher. The card is a single line (what it is, one action, "+N" more waiting; tapping it opens the segment that lists it). A red dot on a segment means news or something waiting there: Friends (a request, a tagged workout, or a friend session you have not seen; clears when the Friends segment is shown), Compete (an invite or a rival ahead), Play (a friend's puzzle dare only). "N more waiting" jumps to the segment holding the next item.
- Friends: friends strip, requests and tagged workouts, the 3-post feed. Compete: invites, active rivalries and challenges, guilds, and a "More" list (challenges, rivalries, leaderboards, organisations, coaching, heroes, codex). Play: the puzzle dare, today's puzzles, Games. The world banner is gone from this tab.
- App only, no API change. The ranking, what the card says and does, and the dot rules are pure and tested (`lib/socialToday.ts`, `test/social-today.test.ts`, 138 mobile tests). UI: `components/game/SocialToday.tsx`, `app/(app)/(tabs)/realm.tsx`; the open segment is kept for the session in `stores/socialSegment.ts`. The card shows whatever has loaded and says "All caught up" only when friends, rivalries, challenges, tags and games all loaded, so a failed request never claims it. The screen's own React wiring is not rendered in a test (no React Native test renderer in the app).
- Verified: mobile typecheck, lint, tests, engine rebuilt. Seen once on a device before the one-line card, the dots and these fixes; not re-seen since.

## "New" dot on the Social tab for friends' activity (2026-12-08)

- The Social (realm) tab now shows its existing attention dot when a friend has logged a session newer than the last one you saw. `stores/feedSeen.ts` keeps, per account and on the device only, the start time of the newest friend session seen; opening the Social tab marks what is on screen as seen. The first open on a device counts what is already there as seen. No API change; it reads the same `/feed` the tab already loads. Only friends' sessions count (not dailies, tests or your own).
- Verified: mobile typecheck and lint. Not verified: on a device. The feed only refreshes on the usual query refetch, so the dot can lag until the app refocuses. Uses `startedAt`, so a backdated log by a friend may not trigger it.

## Shorter Reality Home (2026-12-08)

- Under the rings, one line on what today is worth (`todayLine`): the next rank at 80% or more, then training XP still open with no session yet, then rest & fuel XP still open, then "maxed". Display only, from `/overview` numbers.
- The goal row says how many other open quests there are ("Next goal · 3 more").
- This week is one card: weekly streak (weeks in a row with a session, counted on the device from `/activities/daily?days=56`, shown as "8+" at most), the 7-day bars, and the last session (or "Log your first session"). Today's XP number left the card: the ring shows it.
- Spacing pass: rings 16pt below the name, 16pt below the today line, 12pt between the goal row and the buttons; the captions under the rings ("Nothing logged yet", "of 300 XP") are read by screen readers only, since the today line says the same.
- The three rings fill from empty when Home opens, 80 ms apart left to right (Reduce Motion: no animation).
- Removed from Reality Home: the Quests section and the Recent activity list (the Goals tab and History have both). Fantasy Home unchanged.
- Verified: typecheck, lint, the streak count on six sample weeks. Not verified: on a device; the streak has no API equivalent yet, so it can disagree with any future server-side streak.

## Denser Home header (2026-12-08)

- `HomeHero`: photo cut from 196 to 128pt and the name from 34 to 26pt. The single 200pt "XP today" ring is now three 84pt rings: XP today (against both caps), Training (`xpDay.activity`) and Rest & fuel (`xpDay.lifestyle`). Older APIs without `xpDay` show "–" in the last two. Follow-up the same day: rings down to 72pt with bolder numbers and a faint track in each ring's colour (`Arc` takes an optional `track`); "Start …" and "Log a workout" are now two small buttons side by side; the hero's level pill is gone, since the Level row in the card below already shows it.
- New pt-PT strings: "XP today", "of {cap} XP", "Rest & fuel".
- Verified: mobile typecheck, engine build and tests. Not verified: how it looks on a device or simulator.

- Second follow-up the same day: Home's four-row card (rank, power, level, athlete profile) is now three tiles: rank (wider, 22pt badge, 5pt bar, still opens the rank test when tests block the next rank), power and level (3pt bar). The athlete-profile row is gone: the kicker above the name opens `/evolution` and shows a gold dot when a new profile is ready. The next goal is a one-line card between the rings and the buttons (claim button when complete). New mobile keys `a.dash.tileRank`, `a.dash.tilePower` (en, pt). Verified: typecheck, lint on the changed files. Not verified on a device.
- Third follow-up: Home's baseline card is one line (ruler, title, "10 min · unlocks 6 attributes", small Start/Resume, × for "not now"); the tiles sit 24pt below the buttons so "today" and "you" read as two groups; the rank tile shows its % beside the bar and "Next: {name}" on one line; "Log a workout" is outlined. New keys `a.base.cardShort`, `a.base.cardResumeShort`, `a.base.startShort`, `a.base.resumeShort`, `a.dash.nextName` (en, pt). Verified: typecheck, lint. Not verified on a device.
- Review fixes: the fantasy level card's bar is back to its old height; the baseline card and the next-goal row are no longer one big button, so VoiceOver reaches their Start, × and Claim buttons; the kicker's label reads "Ready: {name}" when a new athlete profile is ready.
- The friends section is no longer on the Reality Home (still under Social → Friends), and Reality Home no longer fetches `/friends`. The kicker shortens instead of pushing its chevron off screen, and is hidden when empty.

## Sport practice trophies (2026-12-07)

**Changed.** Why sport badges were missing on profiles: the 33 painted sport emblems existed in `apps/mobile/assets/badges/sports/` but no trophy used them. Added the practice ladder: 132 achievements (`practice_<sport>_<1-4>`, 10/50/150/400 days practised per sport, 0 XP; new `sport_days` condition and `sportDays` fact, `config/sportFamilies.ts`). The app draws each as a tier rim (bronze to platinum) with the sport emblem on top (`practiceArt.ts`, `TrophyMedal`), in the trophy list, the profile shelf, the trophy room and "next trophies". pt-PT in `i18n/pt-practice.ts`. Engine 1.4.0 to 1.5.0: the upgrade recalculation grants earned trophies quietly (no celebration or notification). See `docs/PROGRESSION.md` section 11b.

Later the same day: the achievements screen and the trophy room show one entry per sport (four tier medals, "Next: …" with a day count from `GET /achievements` `progress`); the profile trophy count and "next trophies" leave practice trophies out or cap them at one.

**Verified.** Engine tests (new `practice-ladder.test.ts`; 386 pass), API and app tests, typechecks, and on the iOS simulator against a local API: the quiet backfill for a demo athlete, the achievements screen and the trophy room. **Not verified:** the profile trophy shelf; the e2e tests and the seed were not run against a database (the new definitions reach production through the seed, so run it on deploy); signature trophies (First 5K and so on) and the sport shelf inside each sport hub are not built; the profile avatar badge is still race or class only.

## Admin switches and deleting organisations (2026-12-07)

**Changed.** Staff get two screens in Settings > Staff: **Feature switches** (the existing `/admin/features` kill switches, now with a UI; Coaching and Organisations first) and **Organisations** (search, delete). New API: `DELETE /organisations/:id` (owner only; also in the app on the club/organisation page) and `GET/DELETE /staff/organisations`. Additive, no migration; deleting cascades members, posts, invitations, templates and the photo, while launched challenges and guilds stay, detached.

**Verified.** Typechecks; new e2e `org-delete.e2e-spec.ts` (owner/staff delete, permissions, global pause); full e2e run 372/374, the two failures (reminders, sports hybrid) are in code this change does not touch. Also run on the iOS simulator against a local API: both Staff screens load, a switch turns Organisations off (athletes got 503) and back on, staff deleted a club, and an owner deleted their own club from its page. **Not verified:** launched challenges keep running for their participants after the club is gone (not tested). Turning Organisations off also blocks an owner from deleting (the whole controller is under that switch); staff can still delete.

## Recruiter badge (2026-12-07)

**Changed.** A code-drawn badge (a banner on a pole, one to three stars, bronze, silver or gold) for athletes holding a recruiting trophy. The tier is the highest trophy earned (`recruiterTier()` in the engine). It joins the existing picker for the badge on the profile photo, next to the athlete and class badges. `PATCH /character` accepts `featuredBadge: 'recruiter'` only once a trophy is earned (400 before); player cards gain `recruiterTier` and show `featuredBadge: 'recruiter'` only while it is still earned. pt-PT: "Recrutador" in `pt-share.ts`. Additive; older app builds show the profile badge instead.

**Verified.** E2E: 400 before the trophy, 200 after, the card shows tier 1. Engine unit test for the tiers and for "no XP, kept once earned". All engine, API unit and mobile tests and typechecks pass. The full e2e run has one failure, `sports.e2e-spec.ts`, which fails without these changes too.

**Not verified.** The badge on a device or simulator (I only drew the three tiers as a flat SVG preview). The badge shows no tier name, only stars and metal. The achievements and trophy-room screens (`achievements.tsx`, `TrophyMedal.tsx`) were being edited by someone else at the time and were left alone.

## Recruiting trophies (2026-12-07)

**Changed.** Three achievements, "One More at the Fire", "A Small Company" and "The Gathering", for 1, 3 and 10 friends who signed up with the athlete's invite code and finished setup. 0 XP, kept once earned (new `friends_invited` condition and `friendsInvited` fact; pt-PT in `pt-share.ts`). The inviter's trophies are checked the moment the friend finishes onboarding, not only at their next session. Engine version left at 1.4.0 on purpose: no coefficient changed, and a bump recalculates everyone. See `docs/PROGRESSION.md`.

**Verified.** E2E: signed up but not set up gives nothing; set up gives the first trophy with no action by the inviter; three live friends give the second; a friend deleting their account keeps the first. Engine, API unit, mobile tests and typechecks pass. One full-suite e2e failure, `sports.e2e-spec.ts` "builds running and hybrid views", fails the same way without these changes.

**Not done: the cosmetic.** There is no unlockable cosmetic mechanism for athletes today: banners are shipped photos, and `Character.title` is free text with no picker in the app. A real cosmetic needs a new banner or badge asset and a picker; that is waiting on an art decision. The trophies show in the achievements list and on the profile like any other. Not verified on a device.

## Invite taps and sign-up credit (2026-12-07)

**Changed.** An invite code is the slug of the athlete's link in capitals (`ABCD2345`). It is accepted wherever a creator code is: `POST /auth/register` `referralCode`, `POST /me/referral` (same first week, once, not your own), and the live check `GET /creators/codes/:code` (valid, names the friend). A creator code is tried first. Credit is a `FriendInvite` row (inviter, invitee, date; additive migration `20261207130000`); no reward hangs on it. `GET /me/invite` adds `code`, `signedUp` and `taps`, and its message carries the code, because a store redirect cannot. `/i/<slug>` and `/g/<tag>` count taps by people (link-preview bots are ignored) in `Profile.inviteTaps` and `Guild.shareTaps`; the invite page shows the code. The sign-up field reads "Creator or invite code", and Friends shows how many joined. Old app builds: the same fields, plus new ones they ignore; their sign-up already sends whatever is typed.

**Verified.** E2E: valid and invalid friend code at sign-up and after, second use 409, own code 400, 7-day window kept, counts per inviter, link previews not counted (friend and guild), pt-PT text. All engine, API and app unit tests, typechecks and the related e2e specs pass.

**Not verified.** On a device, and the sign-up screen with a friend code typed by hand. **Not done:** automatic attribution across the store install (Android install referrer, iOS), so the friend must type or paste the code; no auto friend request or "open the inviter's profile" after sign-up; no reward; deleting either account removes the credit; the inviter cannot reset the link; `GET /me/referral` and the settings card still show creator codes only.

## Personal invite links and a guild link (2026-12-07)

**Changed.** `GET /me/invite` now returns the athlete's own link, `/api/v1/i/<slug>` (new nullable, unique `Profile.inviteSlug`, additive migration `20261207120000`, made the first time they share). The page greets the friend by the inviter's character name; phones go to their store. `message` now comes back in the app's language (pt-PT before: English only). Guild detail gains `shareUrl` (`/api/v1/g/<tag>`), a page naming the guild and saying where to find it; the guild share text now ends with that link. Old app builds keep working: the same fields, and the old `/r/friend` link still opens.

**Verified.** E2E: same slug on every call and a different one per athlete, page text in English and pt-PT, Android redirect to Google Play, unknown slug and malformed slug give the plain page, guild page for a real and unknown tag. API unit and engine tests pass; API and app typecheck pass.

**Not verified.** The links on a real phone, and the pages behind the production proxy. Taps and sign-ups are **not** counted or credited to the inviter, and the app does not open the inviter's profile after install (needs install attribution). The page names the character, not the account; an athlete cannot yet reset their link.

## One path for shared text (2026-12-07)

**Changed.** Every text the app hands to the share sheet (friend invite, guild, club, monthly review, belt, rivalry, evolution, coach link, creator links, data export) now goes through `shareText()` in `apps/mobile/src/lib/share.ts`. It translates each line to the athlete's language, counts the share (`text_shared`, by kind only), and never throws. Seven texts used to go out in English for pt-PT athletes (friend invite, profile invite, evolution, review, guild, belt, and the invite inside them). New pt-PT entries are in `packages/engine/src/i18n/pt-share.ts`. The friend invite is now built in the app from the API's `url` and `name`; `/me/invite` is unchanged for old builds.

**Verified.** `packages/engine/test/share-text.test.ts` (every shared line has a full pt-PT translation, no English words left) and `apps/mobile/test/share-text.test.ts` (nothing else calls `Share.share`). Engine, mobile tests and mobile typecheck pass; lint has no errors.

**Not verified.** The share sheet on a device, in either language. Not done: personal invite links (`?from=`), a guild link, localising `/me/invite` on the server, and the Android file-share path for images (unchanged).

## Disband a guild (2026-12-07)

**Changed.** A guild leader can now disband the guild: `DELETE /guilds/:id` (leader only, 204). Members, requests, events, duels, photo and history go with it through the existing cascades, and its guild challenges (with their participants) are deleted explicitly, also when the last member leaves. The Members tab shows a "Disband guild" button for the leader, with a confirm card. Additive: old app builds keep using leave and kick. pt-PT strings added.

**Verified.** New e2e case (member 403, outsider 404, leader 204, guild and members gone).

**Not verified.** The button on a device or simulator. Other members are not notified; their guild list just no longer shows it.

## Rowing and ski pace on session screens (2026-12-05)

**Changed.** The session screens now follow the shared images. Rowing shows its average pace per 500 m instead of per km; skiing and snowboarding show no pace, only distance and climb. Para swimming no longer gets a per-km pace and reads its distance like swimming. This covers the activity screen, a friend's session, the manual log form and the live screen when a watch records one of these sports. Distance for rowing stays in the athlete's units on these screens (metres only on images, feed and photos). JavaScript only.

**Verified.** `pnpm typecheck`, `pnpm test` (engine 353, API unit 63, mobile 116), `pnpm lint` (0 errors, 38 warnings). On web against the local API: the activity screen of a row and of a ski day.

**Not verified.** The friend's session screen, the log form, the live screen with a watch, para swimming on screen, simulator or phone.

**Then, the same day.** Session screens now give a pace or speed only to the sports images do: running, walking and wheelchair racing (pace), cycling and handcycling (speed), rowing (per 500 m). Surfing, team and racket sports and other activities show distance without a pace. Checked on web: the activity screen of a football session (no pace) and of a run (pace kept); typecheck, tests (mobile 116) and lint as above.

**Then, last.** The result card of a sent coach workout (coaching, sent) now uses each sport's own distance and rate too: speed for rides, per 100 for swims, per 500 m for rows. Same code as the images, whose tests cover it; typecheck, tests and lint pass. The screen itself was not opened (it sits behind the coach plan), so it has not been seen.

## Share: water and snow (2026-12-05)

**Changed.** Item 6, the last of [plan/share-per-sport.md](plan/share-per-sport.md). Swims in metres or yards with /100 and rows with /500 m were already in place from the unit fixes; rowing distance is now in metres too ("8,000 m", imperial athletes included), with pace and power beside it. A ski or snowboard day with elevation logged now leads with **Total vertical** (m or ft), then distance and time. These are the same numbers the feed and profile photos use, so those change too. JavaScript only.

**Verified.** `pnpm typecheck`, `pnpm test` (engine 353, API unit 63, mobile 115), `pnpm lint` (0 errors, 38 warnings). On web against the local API, with the share buttons switched on temporarily: a ski day as story and stickers (story also in Portuguese) and a row with power as story and stickers.

**Not verified.** Simulator or phone, the captured PNG, post and map cards for these two, imperial units on screen, an imported ski day or row, the feed and profile photos on screen.

The activity screens were brought in line the same day (next entry up).

## Share: the name and sport sticker (2026-12-05)

**Changed.** Item 5 of [plan/share-per-sport.md](plan/share-per-sport.md). New sticker **Name and sport**: the sport's icon large, the session's own name over it when it has one ("6b+ boulder"), the main number, up to two other numbers, XP, any record or highlight, and the date. Offered for every logged activity, not for test results. The sheet opens on it when a session has nothing beyond its time, calories and heart rate and no record or design of its own. JavaScript only.

**Verified.** `pnpm typecheck`, `pnpm test` (engine 353, API unit 63, mobile 113), `pnpm lint` (0 errors, 38 warnings). On web against the local API, with the share buttons switched on temporarily: a named climbing session in English, wheelchair basketball in Portuguese (long sport name on two lines), and a BJJ competition with XP.

**Not verified.** Simulator or phone, the captured PNG, a photo behind the sticker, imported calories or the heart rate switch on this design, a very long session name. Ball sports show the app's existing star icon, which looks plain at this size.

## Share: fight designs (2026-12-05)

**Changed.** Item 4 of [plan/share-per-sport.md](plan/share-per-sport.md). New stickers: **Roll tape** (BJJ: kind and gi, tape, rolls, subs, time, favourite finish, belt), **Competition** (medal or "Competed", match record, event, division), **Belt** (the belt worn, with stripes and grade), **Technique** (technique of the day) and **Round tally** (judo, wrestling, karate, martial arts: rounds and marks in fives, up to 40). Each is offered only when the session logged its data, and the sheet opens on the competition, tape or tally design. In the four non-BJJ fight sports rounds now lead the images, with time beside. Story and post cards draw the BJJ belt and the round tally; the story card also prints the technique. To fit the belt, the BJJ number is smaller and the tape shorter. JavaScript only; no API or engine rule change.

**Verified.** `pnpm typecheck`, `pnpm test` (engine 353, API unit 63, mobile 111), `pnpm lint` (0 errors, 38 warnings). On web against the local API, with the share buttons switched on temporarily: a BJJ class, a BJJ competition and a judo session as story, post and sticker; a named karate session (story, sticker) and the BJJ class (story, sticker) in Portuguese.

**Not verified.** Simulator or phone, the captured PNG, a photo behind these stickers, map cards. Not on screen: a competition without a medal or without matches, no-gi on the tape sticker, a dark or kids' belt, more than 20 rounds, a very long technique or event name, wrestling and martial arts sessions.

## Share: the record sticker — 2026-12-05

Item 3 of [plan/share-per-sport.md](plan/share-per-sport.md). Sessions that set a record get a "Record" sticker: the exercise or distance large, the value in the athlete's units, up to three more records under it ("+N more" beyond that), the sport and date. It is the default sticker when the session has no splits, lift sheet or board. With "Show weights" off, load records keep their names and drop their values. Only the activity screen and session recap have records; a share from a profile photo does not. No API change.

Verified: typecheck, engine 353, API unit 63 and mobile 108 tests, lint (warnings only). Web at phone width against a local API: a strength session with four load records, in English and Portuguese, and with weights off.

Not verified: any simulator or phone; the captured PNG; a time or distance record on screen (covered by tests of the value splitting only); the sticker as the default; more than four records.

## Share: cut-off sticker numbers — 2026-12-05

Two causes. On web only, one line of text is capped at its parent's width, including the room left for the sticker shadow, so numbers lost their ends in columns that hug their text; `shaded` now widens that cap on web. Image sharing is switched off on web, so only web previews showed it. On every platform, a long number such as "17,950 kg" was wider than a third of the "One line" and "Route and numbers" rows: it is now set smaller, and the gap between thirds scales with the sticker.

Verified: typecheck, engine 353, API unit 63 and mobile 105 tests, lint (warnings only). iOS 27 simulator (debug build, local API), before the second change: a WOD's story card and stickers showed no cut-off numbers, which confirms the first cause is web-only; this is also the first device look at the WOD board. Web at phone width after both changes: Fran and a long CrossFit session's first four stickers, all numbers whole.

Not verified: the "One line" and "Route and numbers" size change on a device; the captured PNG.

## Share: the WOD board — 2026-12-05

Item 2 of [plan/share-per-sport.md](plan/share-per-sport.md), for WOD, CrossFit and HIIT sessions. A new "Whiteboard" sticker (the default for these): the workout's name large, time and rounds, then each movement with its rep scheme ("21-15-9", "5 × 10") and load, up to 9 lines then "+N more". The poster story and post cards carry the same name and list. The clock leads instead of volume, written to the second ("4:12"), with rounds first among the tiles. The "Bold" sticker prints the workout's name instead of the sport. "Show weights" removes loads and volume. The time shown is the session's length: Ascensis still records no separate score, extra reps or Rx/scaled. No API change.

Verified: typecheck, engine 353, API unit 63 and mobile 105 tests, lint (warnings only). Web at phone width against a local API: Fran on story, post and sticker; a long CrossFit session with a long name in Portuguese on story, post and sticker, with weights off; a HIIT session with only time and rounds on story and sticker.

Not verified: any simulator or phone; the captured PNG; map cards; a board from a profile photo (builder shared, not opened). Web sticker previews of other designs still cut numbers off ("4…" in the small columns of "Bold", in "Column" and, for some values, "One line"); check on a device.

## Share: fixes per sport and the lift sheet — 2026-12-05

Items 0 and 1 of [plan/share-per-sport.md](plan/share-per-sport.md). **Fixes:** handcycling shows speed; swims read metres (or yards) and pace per 100; rowing reads pace per 500 m; ski, surf, team, racket and other sports no longer show a pace (this also applies to the feed and profile photos). Share images use the athlete's units; the splits sticker is still per km. Narrow card tiles shorten "Avg speed" and "Avg power" and tighten long labels. A BJJ share from a profile photo shows rolls, subs and the favourite finish. Logs with no number, route or photo have no Share button. **Lift sheet** (strength, bodyweight, seated strength, core): a new sticker, the default for these sessions, and the same list on the poster story and post cards: one line per exercise, warm-ups left out, the best set marked when sets differ, "+N more" when they do not fit. A "Show weights" switch (on by default, remembered on the device) removes loads and volume. Effort per set is never shown. No API change.

Verified: typecheck, engine 353, API unit 63 and mobile 101 tests, lint (warnings only). Web at phone width against a local API: lift sheet on story, post and sticker, weights off, Portuguese lift sheet, cycling and swim cards, no Share on a habit. Imperial units and the BJJ photo share checked by running the data builders only.

Not verified: any simulator or phone; the captured PNG; the map cards' labels; the final five-line limit of a post card without a record. Seen on web, in stickers this change did not edit: numbers in "Bold", "Column" and "One line" previews are cut off ("1h …") on a strength session; check on a device.

## Share: calories, town sticker, map images, Save to photos — 2026-12-04

Phases 2 to 4 of [plan/share-designs.md](plan/share-designs.md), without the replay video and the public activity link. **Calories:** new optional `metrics.caloriesKcal` (shown, never scored), read from Apple Health and Health Connect, filled in once on sessions imported earlier, shown on the activity screen and stickers. **Town sticker:** the town for one point of the trimmed route, asked of Apple or Google by the device; Android offers a button when location permission is missing. **Map images:** full map and map card for sessions with a route, drawn from a dark native map snapshot. **Save to photos** for cards and stickers (`expo-media-library`, add-only). Sticker text shadows no longer show a faint box around each line. The privacy policy (EN, pt-PT) mentions calories and the town lookup. New patch: `patches/react-native-maps@1.29.11.patch`, so the iOS snapshot follows the map's dark look and hidden points of interest.

Release: deploy the API first (an older one drops calories). Needs a new store build (new module, Android permission `READ_ACTIVE_CALORIES_BURNED`, maps patch), and the Health Connect declaration in Play Console must list active calories.

Verified: typecheck, engine 353, API unit 63 and mobile 91 tests, lint (warnings only). API integration tests 367 of 368; the failure (`sports.e2e-spec.ts`, running and hybrid views) depends on the day of the month. iOS Simulator against a local API: calories on the activity screen and stickers, town sticker, both map designs, story and post map, Save to photos with its permission prompt.

Not verified: any physical phone; anything on Android (map snapshot, town lookup, saving, calories); calories from real Apple Health data; Portuguese on a device. The activity screen's own map still shows shop names: `RouteMap.tsx` passes `showsPointsOfInterest`, while iOS reads `showsPointsOfInterests`.

## Share stickers: 15 new designs — 2026-12-04

Phases 0 and 1 of [plan/share-designs.md](plan/share-designs.md). Share code moved to `components/share/` (data, rules, one template per design). The sticker mode is now a two-column grid with 16 designs for a run with a route and splits: Splits, Bold, route with numbers, big numbers, route only, one line, grid, column, capsules, side numbers, route with side numbers, route with table, table, route behind numbers, start time and ticket. Each shows only when the session has its data, and all carry the new mark. Average heart rate can be added to stickers with a switch, off by default and remembered on the device; the story and post cards still never show it. Cards now show climb as the third number, numbers in their tiles no longer cut off, and splits include the part kilometre when its pace is believable. `activity_shared` records the design. No API change.

Verified: engine and mobile typecheck, engine and mobile tests (new `share-designs.test.ts`), lint on the share files; every design on web (phone width) in English and the Portuguese labels, heart rate switch, selecting a design. Web needed a temporary switch to show the sheet.

Not verified: any phone. Transparency of the copied PNG, pasting into Instagram, the rotated side numbers and fonts in the capture, grid scrolling speed, and light theme.

## New logo everywhere — 2026-12-04

The summit path mark replaces the old runner in the welcome screen, Home and session headers, live-session banner, share cards, Apple Watch and Wear OS sport picker, and `assets/brand/ascensis-logo.svg`. It is now a single flat shape tinted where drawn: white on photos, theme text colour elsewhere (the header wordmark too, no longer gold). Android notifications (live session and push) got their own small icon from the same shape. The old full-colour XML is deleted.

Verified: mobile typecheck, lint (warnings only), 81 tests; Android drawables compile with aapt2; welcome, Home header, session header and live banner on web against the local API.

Not verified: share cards, light theme, any native build (watch, Wear, Android notifications). Native pieces need a new store build; the changed native files also mean an update published from this code will not reach builds iOS 30 / Android 32. The iOS Live Activity still uses the system mountain symbol (file images are unreliable there). The Play Console listing icon is uploaded by hand.

## Social tab: a way to all guilds — 2026-12-04

- **Changed (app only):** the guild list on the Social tab has an **All guilds** link, so members of a guild can reach the others and found another. Before, the shortcut disappeared on joining.
- **Verified:** mobile typecheck, and the link on Expo web against a local API.
- **Not checked:** iOS or Android. Not in builds iOS 30 / Android 32.

## New full-screen introduction with a connect-your-workouts step — 2026-12-04

- **Changed (app only):** the 13-step tour in a small card is now a full-screen introduction: welcome, the + button, overall power, progress, training with others, **bring your workouts in** (Android: pick a watch brand or no watch, setup steps, open the app, check the connection; iPhone: Apple Health only; omitted on web) and a last page with the first-run choices and where to find it again (Settings → Help). The full tour text moved to Settings → Help → How Ascensis works (`settings/guide`). On a first run it replaces the separate permissions sheet.
- **Fixed during emulator testing:** on Android the welcome picture ran under the text; the connect step forgot the chosen watch and the first check always read as refused; the success text claimed workouts were imported when they may be waiting for review.
- **Verified:** typecheck, mobile tests, eslint on the changed files. Web export in Portuguese: the introduction pages and the guide. Android debug build on an emulator against a local API: the pages, brand choice, phone-only route, Play Store button, access refused and allowed, workouts found, last page, replay from Settings.
- **Not checked:** iOS, a real phone or watch, Portuguese or dark theme on Android, small screens, the "no workouts yet" result on a device. Needs a new store build (new native module). If the app is closed mid-introduction after workouts were found, the older setup sheet appears instead of the introduction resuming.
- **Sign-up and profile setup (same day):** sign-up has the larger heading; the four setup steps share a progress bar, Day One shows three short points, disciplines are large tiles, and the character step is photo and name only (the preview name, "dormant" line and appearance note are gone). Years of experience and the reference and age notes stay. The welcome screen is unchanged.
- **Verified for these:** typecheck, mobile tests (81), eslint on both files, and a full web run in Portuguese at 375 px against a local API, from a new account to Home. Not seen on Android or iOS, in English, or with the keyboard open.

## Painted achievement, challenge and league art in the app — 2026-12-04

- **Changed (app only, no API or engine change):** all 44 achievements have painted medals (30 new; the three rank ones reuse rank art, `wakened` the Trained Athlete badge), shown in the lists, trophy room, profile shelf, "Closest to earning" and the unlock celebration. Finished challenges have a painted medal per objective, replacing the vector rosette. Guild screens show the league crest. 46 new images; a web export has 7.6 MB of assets in all.
- **Locked medals:** painted ones now show the art faded with a small corner lock (before, a dark silhouette, and on web the lock was hidden behind it). Checked on web in the trophy room's achievement tab.
- **Verified:** mobile typecheck, unit tests (81 passed), eslint on the changed files. On a web export with a localhost mock API: achievement list (unlocked and locked), challenge medals, unlock celebration, guild page and league tab crests.
- **Not checked:** iOS or Android, "Closest to earning", the profile shelf. Sport, feature, month and redrawn profile art is still not registered.

## Achievements and trophy room: virtualised lists — 2026-12-04

- **Changed:** both screens now draw only the rows near the viewport. `Screen` takes an optional `rows` list (a `FlatList`); the trophy grid is three tiles to a row. Not grouped by sport: neither screen has sport data yet.
- **Verified:** mobile typecheck, unit tests (80 passed), eslint on the three changed files. On a web export with a localhost mock API (120 achievements, 40 challenges) at 375 px: both screens render, rows mount as you scroll to the last one, achievement search keeps focus, a medal opens its detail and the Challenges tab filters.
- **Fixed:** long tab labels ran into each other in the trophy room. Segmented controls (all of them, app-wide) now size each segment to its label plus an equal share of the spare width. Checked on web: trophy room at 375 and 320 px, in Portuguese at 320 px, and the two-tab control on Achievements.
- **Not checked:** iOS or Android, scrolling smoothness on a device, tap-the-tab scroll-to-top, pull to refresh, painted achievement art, the other screens with segmented controls.

## Android watch setup guide, and sync failures that hid themselves — 2026-12-04

- **Why:** a Samsung Health athlete's syncs brought only step totals, never a workout, and nothing in the app said what to set up. Huawei athletes get nothing either.
- **Added (Android):** Settings → Health data → Get your workouts in (`settings/health-setup`): a phone-only option (record in Ascensis, or through Strava or Samsung Health) and a guide per watch brand (Samsung, Xiaomi, Huawei, Garmin, Amazfit, Pixel/Fitbit, OnePlus/OPPO, HONOR, Polar, COROS, Suunto, other), buttons that open the watch app or its Play Store page (new local module `modules/ascensis-apps`), and **Check connection**, which says whether Health Connect holds workouts from the last 30 days and which apps wrote them. A failed health permission on first run now opens it. Content in `src/lib/watchGuides.ts`; en and pt.
- **Fixed:** a failed sync no longer sets the connection to `error`, which stopped automatic syncing (API; deploy first, rows already in `error` need one tap on Connect). The app syncs on opening after 30 minutes (was 6 h) and re-reads 7 days (was 3).
- **One platform at a time:** the tutorial's health line and the plan renewal note now name only the phone's own health app and store, and the setup guide redirects away on iOS. The legal and support web pages still cover both.
- **Needs a new Android store build** (native module).
- **Verified:** typecheck, lint, unit tests, the integrations and detected-activities e2e files, Kotlin compile and manifest merge of the new module, and the guide screen in Portuguese on Expo web (default, Huawei and phone-only). The iOS and Android message split was checked by reading the code, not on either system.
- **Not checked:** anything on an Android phone, including opening other apps, Check connection and the first-run hand-off. Brand menu names come from maker pages and third-party guides, not from the apps; Xiaomi, Amazfit, HONOR and COROS are the least certain. No dependable direct Huawei or Suunto route was found, so they go through Strava or Health Sync (neither tested).

## New app icon: summit path, white on black — 2026-12-04

- **Changed:** iOS, Android adaptive (and themed), watch and Wear OS icons, favicon, Play Store icon, and the splash and restart cover (background now `#000000`). Master: `apps/mobile/assets/images/icon-master.svg`.
- **Needs a new store build**; an over-the-air update cannot change the icon or native splash.
- **Verified:** mobile typecheck and unit tests, resolved Expo config, rendered previews of the exported files.
- **Not checked:** on a device or watch. The in-app logos, the monochrome emblem (including the Wear OS in-app one), marketing and store screenshots still show the runner.

## Sport banners and removing a discipline — 2026-12-04

- **Banners:** sleep, water and meal logs use their own art (they fell back to "other sport"); steps use the walking photo and habits the mind photo. The "Start a session" banner on the log screen follows the last sport that can be timed, not the last entry (a meal gave it the generic photo).
- **Disciplines:** edit profile can remove any discipline, including ones enrolled by logging. **API deploys first** (migration `20261204120000_removed_disciplines`, additive): `PUT /me/disciplines` takes an optional `remove` list and `Profile.removedDisciplines` stops old sessions enrolling it again. A session recorded later, a test or a grade brings it back. Older apps behave as before.
- **Verified:** typecheck, lint, unit tests, API e2e (366 of 367; the known `sports.e2e-spec.ts` "builds running and hybrid views" failure remains), and on Expo web: nutrition and sleep banners, the log screen banner after a meal, removing a practised discipline and reloading.
- **Not checked:** on a device. The iOS Lock Screen live activity still shows the Ascensis mountain symbol for every sport (unchanged).

## Coaching: check-ins, food guidance, progress photos, alerts; CrossFit hub — 2026-12-03

- **API (needs a deploy, with the five `20261203*` migrations; additive only):** coach client profiles with goals and private notes, weekly check-ins with coach replies, food guidance, progress photos shared per coach, assessment protocol details and coach verification. The roster lists each athlete once and its alerts use real data (last shared session, overdue workouts, missed check-ins). Deleting an account clears `progress-photos/<userId>/` in R2, and the data export includes check-ins, meal plans and coach comments. e2e: `test/coach-client.e2e-spec.ts`.
- **App (ship after the API deploy):** athlete page with Summary, Sessions, Check-ins and Photos; weekly check-in; progress photos; food guidance; CrossFit hub and banner. Copy is in en and pt.
- **Local demo data:** `pnpm db:seed:coach`.
- **Verified:** typecheck, lint, unit tests, API e2e (365 of 366; `sports.e2e-spec.ts` "builds running and hybrid views" also fails without this work), and the main coach and athlete screens on Expo web.
- **Not checked:** on a device; the assign-workout screen; the coach's food guidance editor; submitting a result or promotion from the athlete page.

## Test duel (Phase 5.2) — 2026-12-02 (branch `claude/assessment-test-duel`, on top of Phase 5)

The R9 "test duel" from [plan/assessment-engagement.md](plan/assessment-engagement.md): two friends take the same standardized test within 7 days, and the higher score wins.

- **Design:** a duel is a rivalry with metric `test` and `Rivalry.testKey`, so it reuses the existing challenge, accept, settle, XP, record and notification flow. It is not in `RIVALRY_METRICS`, so the generic rivalry picker does not offer it. It always runs 7 days. You can have one open duel and one open ordinary rivalry with the same person, and a duel takes one of the 3 rivalry slots.
- **Engine:** `TEST_DUEL`, `countsForDuel`, `duelScore` (best whole-number score of the test inside the window, 0 with none) and `duelWinner`. Only `standardized_test` / `verified_competition` results that are accepted or verified count. Results derived from training (`activityId`), milestones, self-reported, flagged and rejected results never count. Tests: `test/test-duel.test.ts`, plus pt copy.
- **API (needs a deploy, with migration `20261202170000_rivalry_test_duel`):**
  - `POST /rivalries` with `metric: 'test'` and `testKey`. It is refused with 403 unless the two are accepted friends, both when the duel is sent and when it is accepted (an unfriend in between blocks it), and with 400 for a test that is not standardized.
  - The view adds `testKey` and `testName`. Scores are in `pts` (0–100) and raw values are never returned.
  - Settling uses `duelWinner`. Duel-specific titles go to the inbox and push. The rival-ahead reminder names the duel.
  - e2e: `test/test-duel.e2e-spec.ts` covers a non-friend refused, a non-standardized or unknown test refused, the live score showing only scores, a win on the best in-window score, a tie, no result (one side tested; neither tested, nothing paid), and an unfriend before accepting.
- **App (ship after the API deploy):**
  - "Duel a friend" on the test screen, beside the friends line. It shows even when no friend shares results.
  - A new `rivalries/duel` screen: pick a friend, see their shared score (never their value), add an optional word, send.
  - The rivalry detail reads "Test duel · {test}" and puts "Take the test" (opened with `from=duel`) beside the salute. It has duel-specific step copy, a "The duel" section and share lines. A duel rematch reopens the duel screen.
  - Analytics: `test_duel_opened`, `test_duel_sent`. Copy is in en and pt.
- **Verified:** engine 348 tests, mobile 76, API unit 63, API e2e for the duel plus `social`, `test-sharing`, `moderation` and `reminders` (52 tests), typecheck, and lint (2 old warnings). Expo web was run against this branch's API on a scratch local database (ports 3334/8112, because 3333/8111 were serving other checkouts): send from the test screen, accept, record a result through "Take the test", then the live lead (63 vs 52 pts), all in en and pt. **Not verified:**
  - Settlement on screen (covered by e2e only).
  - Push delivery.
  - The rivalry list card's test name in pt.
  - Native iOS and Android.
- **Known gap:** the accept narrative is still generated in English on the server (pre-existing for all rivalries).

## Confirm with a test, share and compare (Phase 5) — 2026-12-02 (branch `claude/assessments-engagement-audit-48f9e4`)

Phase 5 of [plan/assessment-engagement.md](plan/assessment-engagement.md): R8 (derived results as "confirm with a test") and R9 (share and compare), without the test duel.

- **Engine:** `confirmableResult`; pt words for the share card and privacy toggle.
- **API (needs a deploy, with migration `20261202150000_public_test_results`):** `Profile.publicTestResults` (off by default), feed `include=daily,tests`, `GET /assessments/:typeKey/friends`. e2e: `test/test-sharing.e2e-spec.ts` (sharing off by default, scores never raw values, strangers/self-reported/flagged/muted left out, 404 for unknown tests, old builds unchanged).
- **App (ship after the API deploy: an older API ignores the privacy switch, so it would flip back to off):**
  - R8: the activity-detail nudge, the prefilled test screen with its required switch, and "From training · provisional" on the catalogue, test screen and attribute detail.
  - R9: the privacy switch, the feed card, the friends line, and the result and baseline share cards (`assessment_shared`).
- **Verified:** engine 342 tests, mobile 76, API unit 63 and e2e (47 files, 352 tests), typecheck, lint (2 old warnings). On web at 375 px against the local API: the run's nudge and its copy, the prefilled 5 km test (27:39, dated Tue 1 Dec, Record disabled until the switch is on), the catalogue and attribute labels, and the privacy switch rendering. **Not verified:**
  - On screen, because the local API runs from `main`: the feed card, the friends line, and saving the privacy switch.
  - The share images (no image sharing on web).
  - Recording a confirmed result end to end.
  - pt on screen.

## Test quest and retest reminders (Phase 4) — 2026-12-02 (branch `claude/assessments-engagement-audit-48f9e4`)

Phase 4 of [plan/assessment-engagement.md](plan/assessment-engagement.md): R6 (a reliable weekly test quest) and R7 (retest reminders).

- **Engine:** `dueRetests`, `testQuestDue`, `TEST_QUEST_KEY` in `assessments/suggest.ts`; pt words for the reminder.
- **API (needs a deploy):** `weekly_assessment` is no longer random. It is one of the 4 weekly quests when the athlete has no standardized result yet (even at level 1) or a taken test is past its retest interval. New evening reminder `retest_due` (last in priority, at most once in 7 days, +40 XP only when the XP cooldown has passed), `data: { screen: 'test', typeKey }`. e2e: `quest-loop` (2 new), `reminders` (1 new); `pick.spec` (3 new).
- **App:** the test quest's button opens the baseline or the most overdue test; a `test` push opens that test (`from=push`) and fires `retest_reminder_opened`.
- **Verified:** engine 340 tests, mobile 74, API unit 63, API e2e (46 files, 348 tests), typecheck, lint (2 old warnings). **Not verified:** a real push on a phone, the quest button on screen (the local API runs from `main`), pt on screen.

## The 10-minute baseline (Phase 3) — 2026-12-02 (branch `claude/assessments-engagement-audit-48f9e4`)

Phase 3 of [plan/assessment-engagement.md](plan/assessment-engagement.md): R2 (baseline flow) and R5 (first week).

- **Engine:** `XP_RULES.assessment.baselineMaxPerDay: 6`, `XP_RULES_VERSION` → `xp-v2`. `baselineExemptionOpen`, `assessmentDailyCap`, `TEST_WINDOW_SEC` / `testWindowSeconds` (burpees 5 min, 6-minute push and arm crank).
- **API (needs a deploy):** `POST /assessments` accepts `inBaseline`. On the athlete's first baseline day, baseline results use the 6-a-day cap and their XP entries carry `baseline: true`; from the next day the normal 3-a-day cap applies. The catalogue returns `baselineXpOpen`. e2e: `test/assessment-baseline.e2e-spec.ts`.
- **Baseline flow** `app/(app)/assessments/baseline.tsx`: intro (tests, attributes, minutes, XP), one test per screen (progress pill, protocol always open, timer, result, Skip / Save), summary (attributes ? → value, potential reveal, XP, what is left with "Do the rest"). Resting heart rate is prefilled from a health-app reading from the last 7 days (as an estimate), or "Measure tomorrow morning" sets a 7:30 local reminder that opens the baseline. Events `baseline_started`, `baseline_step`, `baseline_completed`; `assessment_recorded` gains `inBaseline`.
- **Resume:** `lib/baselineProgress.ts` (pure, tested) + `stores/baseline.ts`, saved per account (secure storage; localStorage on web).
- **Shared pieces:** `components/game/AssessmentInput.tsx` (result entry, now used by the test screen too), `TestTimer.tsx` (3·2·1 then stopwatch for holds and short timed tests, or a countdown for fixed-window tests; on the test screen too), `StartCountdown.tsx` (moved out of `start.tsx`).
- **Entry points:** catalogue header card and Home `BaselineCard` (days 0–14 after setup or while a baseline is open, fewer than 3 core attributes with standardized results, hidden on a day with a logged session; "Not now" = 3 days, twice = for good); one line under the first session recap (once); the Home rank gate and Power's test requirement open the baseline before it is done. Day One intro copy names the baseline (en + pt).
- **Verified:** engine 336 tests, mobile 71, API e2e (baseline, catalog, track-a) 40, typecheck, lint (2 old warnings). Web at 375 px against the local API: intro, stopwatch with 3·2·1, save, skip, resume after reload, "Measure tomorrow morning", summary, "Do the rest", the burpees 5:00 timer. **Not verified:** the timer and haptics on a phone (web timers throttle), the reminder notification, the Health prefill, the Home card and post-session line on a fresh account, pt on screen. The local API ran from `main`, so the XP exemption was only checked by the e2e tests.
- **Open question:** it is called the "10-minute baseline", but the six tests' minutes add up to 14 (setup included). The intro no longer shows a total.

## Assessment quick wins (Phase 2) — 2026-12-02 (branch `claude/assessments-engagement-audit-48f9e4`)

Phase 2 of [plan/assessment-engagement.md](plan/assessment-engagement.md): R1, R3, R4, R10, R11 from the [audit](ASSESSMENT_ENGAGEMENT_AUDIT.md).

- **API:** `GET /assessments/catalog` also returns per type `lastXpAt` and `standardizedOnRecord`, and `xpPaidToday` (athlete's local day). e2e: `test/assessment-catalog.e2e-spec.ts`. Needs an API deploy; until then the app falls back to the latest result's date.
- **R3, reward before and after:** `components/game/TestReward.tsx`. The test screen shows "What you get" (XP or when XP comes back, each attribute it unlocks or updates, the rank-gate count, steps to potential). After recording, it shows each attribute before → after, a rank-up, then power.
- **R1, Unlock:** untested attributes show a gold lock and "Unlock" that opens the starter test directly, on the Profile rings (own profile only), the attributes panel, the sport hub score rows and balance card, the Profile potential prompt and the Power screen's uncharted potential. `useNextUnlock()` picks the first unmeasured core attribute, preferring a no-equipment test.
- **R4, rank gate:** when standardized tests are the only thing left for the next rank, Home's rank row and hero say "N tests away from {rank}" and the row opens a test. Rank requirements on Power are tappable (tests → a starter test, core attributes → catalogue "Not taken"), with a note on which rank needs tests.
- **R10:** inbox "Unlock your profile" card while fewer than 3 core attributes are measured. Catalogue: each test listed once with "Also {attribute}", a "No equipment" filter, minutes per row, "Start here" on the suggested test.
- **R11:** the audit was wrong that those strings were untranslated (the UI primitives translate via `packages/engine/src/i18n/pt.ts`); audit and plan corrected. Fixed the real bug: the potential hint's pt plural ("avaliaçãos"), now `a.potential.one/many`.
- **Verified:** engine 332 tests, mobile 62, API e2e (catalog + track-a) 37, typecheck, lint (2 old warnings). Web at 375 px against the local API (en): Home, Profile rings, Power, inbox, catalogue with `filter=noeq`, deep squat and push-up test screens. **Not verified:** pt on screen, dark/light toggle, a fresh account (inbox card, rank gate) and the after-record card, on device.

## Assessment funnel tracking and test suggestions — 2026-12-02 (branch `claude/assessments-engagement-audit-48f9e4`)

Phases 0–1 of [plan/assessment-engagement.md](plan/assessment-engagement.md), from the [assessment engagement audit](ASSESSMENT_ENGAGEMENT_AUDIT.md). No visible UI change yet.

- **Engine:**
  - `config/assessment-guide.ts`: equipment and minutes for every test, a starter test per core attribute (seated variants for adaptive athletes), and the 10-minute baseline battery.
  - `assessments/suggest.ts`: `starterTestFor`, `baselineBattery`, `rankTestGap`, `testRewardPreview` (XP or cooldown, attributes filled, rank-gate count, steps to potential).
- **Phone analytics:** new events `assessment_prompt_seen`, `assessment_prompt_tapped`, `assessment_opened`, `assessment_abandoned`; `assessment_recorded` gains `from` and `firstTime`. Every link into assessments carries a `from` surface (`lib/testLinks.ts`, `lib/assessmentLinks.ts`). The catalogue accepts `?filter=new|due`.
- **Checked:**
  - engine tests (332), typecheck and lint;
  - mobile typecheck, lint and unit tests (55);
  - the local API accepting the extra record fields;
  - the catalogue filter and the test screen in the web build.
- **Not checked:** events in PostHog. They send only from release builds with consent.
- **Ships as:** an EAS update. No API change.

## After a log: the reward comes first — 2026-12-02

The screen after logging an entry (`log/[type].tsx` result) was audited in the web build at 375 px in Portuguese and reworked.
- **New `LogReward` panel** (`components/game/LogReward.tsx`), above the share card for training and inside the card for other entries: big +XP with its reason (or, for 0 XP, why); the level bar played from before to after ("Faltam 7 XP para o nível 5", "Nível 5 alcançado"); today's training-XP meter and what the next session pays (50% / none); a line when this session was paid at a share ("Sessão 2 de hoje: paga a 50%"); power with its direction (▲ green, ▼ muted with a note that power follows current form and rank keeps the peak), tappable to Power or "Why my numbers changed". Non-training entries show the old combined day line instead of the training meter. The separate "XP desta entrada" notice is gone (it repeated the XP); "Along the way" (PRs, quests) moved above the share card.
- **Done and Log another are pinned** in the footer; the recap card is tall and Done used to fall below the fold. Share in the recap is now secondary, so there is one primary button.
- **Web layout bug fixed:** Reanimated 4.7 on web pins any element with a *custom* entering animation to `position: absolute` when it ends, so the next element slid under it (Done sat on top of the XP notice). `motion.enter` now uses the stock `FadeInDown` on web; native keeps the eased, 8 px version. This affected every `Notice` on web.
- **Locale:** share-card distance and speed in the app's language ("10,20 km", was "10.20"); "Lv 4" → "Nível 4"; the hero number no longer splits on Portuguese thousands spacing ("12 345" steps was read as number 12 + unit "345"); added the missing pt string for "beyond two sessions in a day" (it rendered half-translated).
- **Celebrations:** reaching a rank no longer shows a second modal for its `rank_<rank>` achievement (store dedupe; the achievement is still awarded).
- **Checked:** mobile typecheck, lint, unit tests; engine unit tests; web build at 375 px in Portuguese for a first run (+XP), a second run (50%), a third run (0 XP with reason), and a sleep entry with level-up and rank-up (power ▲).
- **Not checked:** on a device; the power-down (▼) row was seen only before the change (3530 → 3361 after a run) and not re-triggered; English UI; light theme. The day meter for a sleep logged for last night shows that night's day, still labelled "Hoje" (unchanged copy).

## Profile in tabs — 2026-12-02 (branch `claude/profile-audit-banner-022b45`)

Your own profile was one scroll of about 3,300 px (4.4 phone screens) even for a new account, with the same things shown twice (attributes, athlete profile, trophies, power) and a "Journey" tab next to a "Your journey" section. Now:

- **Header** (who you are, as friends see you): banner, photo, name, badges, Edit profile / Invite. The Photos, Friends and Power counts are shortcuts (Activity tab, friends list, Stats tab).
- **Three tabs pinned under the status bar once scrolled past** (`Screen` gained a `pinned` option): **Activity** (trophies, then photos / activities / timeline; the photo grid shows 9, then "Show all"), **Progress** (12-week chart, calendar, one "In review" card with month / last month / year chips, closest trophies, body map) and **Stats** (rank and power, athlete profile, attribute rings, practice hours, belts, my sports, and the journey tools as a 2×4 grid of tiles instead of an 8-row list). Tapping a tab from the pinned bar starts that tab at its top. The tab you last opened is kept while the app runs.
- Other players' profiles keep their layout; their "Journey" tab is renamed "Timeline" and their photo grid is capped at 9 too.
- **Measured at 375 px:** Activity 934 px, Progress 1,447 px, Stats 1,686 px (was 3,286 px in one page).
- **Checked:** mobile typecheck, lint and tests; the three tabs, the pinned bar and tab switching from it in the web build at 375 px, English and Portuguese. **Not checked:** on a device (the pinned bar uses scroll events and an overlay, which can behave differently on iOS/Android), with many photos, and a friend's profile on screen. JavaScript only: ships as an EAS update.

## New set takes the keyboard — 2026-12-02 (branch `claude/live-focus-new-exercise-c93522`)

Adding an exercise or a set left the keyboard on the field you were in. Now the new set's first field (reps, or seconds for a hold) takes focus. The fix is in the shared `SetsEditor` (`apps/mobile/src/components/game/SetsEditor.tsx`), so it covers the live session for Strength, WOD, Bodyweight, Core and Seated strength, the log form (`log/[type].tsx`) and the coach workout editor. All three ways to add are covered: Add set, picking from the exercise sheet, and creating a custom exercise. For "Wall balls 3x20", focus goes to the first of the new sets.
- Focus is asked for only by those add actions. The first render, template fills, watch or live pre-fills and reloads never take focus. The pure parts (where a set is inserted, when a pending focus can be served) are in `src/lib/setRows.ts`, with tests in `test/set-rows.test.ts`.
- From the exercise sheet, focus waits until the sheet has closed (`Modal onDismiss`). While the sheet is up it holds focus, and on web it gives focus back to "Add another exercise" as it closes. Android may not report the close, so there focus waits 350 ms instead.
- **Checked** in Expo web at 375×812 with a local account:
  - Live Strength: two exercises from the sheet in a row, each picked while the previous reps field was focused and typed in. Focus landed on the new reps field each time, on screen.
  - Add set twice on a mid-list exercise: focus went to each new copied set.
  - Reload with 3 exercises: nothing focused.
  - Log form opened from Finish: nothing focused on load, and a new exercise took focus.
  - Live WOD: one exercise from the list, then a custom "Wall balls 3x20". Both took focus.
- **Unverified:** device keyboard behaviour on iOS and Android. That covers whether the keyboard stays up through the sheet closing, the iOS `onDismiss` timing, the Android 350 ms fallback, and whether the live ScrollView scrolls a field hidden by the keyboard into view. On web, focusing scrolls it into view. On native nothing scrolls it explicitly, but the new row sits just above the button you tapped.
- Seen while testing, not changed: on web, a custom exercise's Edit button is nested inside its picker row's button, which logs "<button> cannot contain a nested <button>".

## Profile banner and profile audit — 2026-12-02 (branch `claude/profile-audit-banner-022b45`)

- **Banner choice:** athletes pick the photo that heads their profile and Home from the sport photos the app already ships (the 31 sport-header families; no uploads). Saved on the server as `Character.bannerKey` (migration `20261202120000_profile_banner`, nullable, additive), set with `PATCH /character { bannerKey }` (null = follow the main sport), validated against `PROFILE_BANNERS` in the engine, and returned on the progression overview and on player cards, so friends see it too. One resolver (`useMyBanner` in `components/art/banners.ts`) feeds both Home and the profile, so they never disagree; with nothing chosen it is the main sport's photo, as before. "Start {sport}" on Home still follows the main sport, not the banner.
- **Where:** a "Banner" button on the profile banner, and a "Profile banner" row in Edit profile. A tap saves and closes; the overview and player caches are patched at once and then refetched. Strings in English and pt-PT.
- **Profile audit fixes:** a gap of about 160 px under the photo grid (shared `Async` used `flex: 1`, so two of them in one scroll view split the page evenly; now `flexGrow`), Edit profile / Invite a friend buttons raised to a 44 pt target, list titles wrap to two lines instead of truncating ("Porque mudaram os meus números"), and missing pt-PT for "dezembro so far", "2026 in review", "2 de 8 physical attributes avaliados" and "1 conquistados".
- **Checked:** engine, mobile and API typecheck, lint and unit tests; API e2e (new banner test in `profile.e2e-spec.ts`, plus the full suite); profile, picker, Edit profile and Home in the web build at 375 px in English and Portuguese against a local API on a fresh database, including choosing, switching and resetting the banner and Home updating without a reload.
- **Not checked:** on a device (iOS/Android), light theme, and the `Async` change on screens other than Home and Profile. Needs the API deployed with the migration before the app update ships (an older API ignores `bannerKey`, and the app then falls back to the main sport).

## Sport hubs: no wrapping, less scrolling — 2026-12-02

The sport pages on the profile (`/sports/running`, `/sports/strength`, `/sports/hybrid`, `/bjj`) at phone width, mostly in Portuguese:

- **Wrapping fixed:** stat numbers set the unit small beside the number on one line ("10,2 km", "5:13 /km" no longer break under the number). Hero and hybrid buttons sit side by side when they fit and stack full width when they do not ("Começar uma corrida" was three lines). Long milestone badges wrap inside the card instead of running off it. The hero now has rounded corners and a gap before the next card.
- **Numbers in the app's language:** `formatDistance` now uses the locale (was "10.2 km" next to "8,5 h" in Portuguese, app-wide); new `formatFixed` for bodyweight ratio and subs per roll; "1,000" on Your scores; "1 run" not "1 runs" on hybrid.
- **Running hub is about half as long:** the slogan block is gone (the hero is now this week, the two buttons and the eight-week bars with their totals); the second "Last eight weeks" line chart, which repeated the bars, is removed; this week's distance and runs are no longer repeated in a second stat card (one card: all-time, this month, average pace, longest); recent runs are one card with dividers.
- **Tabs, like /power:** each hub keeps its summary and any "missing details" nudge on top, then a three-way `Segmented` switch (`HubTabs` + `HubPanel` in `SportHub.tsx`). Running: Runs (5 latest + Show all, Your routes) · Progress (scores, run of the month, six months) · Records (best times, milestones). Strength: Progress · Lifts (lift charts, body map) · Milestones. Hybrid: Progress · Milestones · Races. BJJ: Progress (sub of the month, six months, mat hours, competitions) · Finishes (body map, finishes) · Partners. Empty tabs say what to log. The tab resets to the first on each visit.
- pt-PT: `'Your lifts'` is now "Levantamentos" so the header fits one line; new key `'Show all ({count})'`.
- **Checked:** mobile typecheck, lint, unit tests; the four hubs in the web build at 375 px in English and Portuguese against a local API and a seeded athlete (no element wider than the screen). **Not checked:** on a device. JavaScript only, but under the fingerprint runtime (below) it reaches users with the next store build, not builds already shipped.

## EAS updates are scoped by fingerprint — 2026-12-01

`runtimeVersion` in `apps/mobile/app.json` is now `{ "policy": "fingerprint" }` (it was `appVersion`). Before, every 1.0.0 binary (iOS 11–24, the iOS build 20 in review, Android 18) shared runtime "1.0.0", so an EAS update from main would have reached them all. Main has native changes those binaries lack: Expo 58.0 → 58.1, `expo-location` imported without a fallback in `src/lib/gpsReadiness.ts`, the Apple Watch target and the `ascensis-watch` module. That update would likely have crashed them on launch. From the next build, an update reaches only binaries with the same native fingerprint (currently `db74604…` on both platforms). Binaries already shipped keep runtime "1.0.0", and no new update will target that runtime. **Consequence:** the detected-activities review flow, and anything else built since those binaries, ships to users in a new binary, not in an update to builds 20 or 18.

## New activities detected (review before posting) — 2026-12-01 (branch `detected-activities-review`)

Like Strava: a workout a watch writes to Apple Health / Health Connect (Huawei, Garmin, Samsung, Strava…) is no longer posted straight away. The sync holds it, the app shows "New activity detected", and the athlete checks the type, adds a title or a note, then adds it or discards it. Only then does it earn XP, records and a place in the feed.

- **Server:** `DetectedActivity` table (migration `20261201120000_detected_activities`) and `HealthConnection.reviewImports` (default on). `DetectedActivitiesService` holds, lists, confirms, discards and auto-confirms. `HealthImportService` is the per-workout import, moved out of `HealthController` so the sync and "Add activity" share it. Routes:
  - `GET /integrations/health/detected`
  - `POST …/detected/:id/confirm` with `{ typeKey?, title?, notes? }`
  - `POST …/detected/:id/discard`
  - `POST …/detected/confirm-all`
  - `PATCH /integrations/health/:provider` with `{ reviewImports }`
- **What is held:** only new sessions on routine syncs. These go through as before:
  - a record already imported;
  - one the rules reject;
  - another recording of a session already on file (it still fills that session in);
  - daily steps, sleep, water, meals and habits;
  - Ascensis watch workouts (`recordedInAscensis`);
  - anything older than 14 days;
  - first syncs and "Sync last 30 days" (the app sends `review: true` only on routine syncs, so older app builds keep the old behaviour).
- **Two copies of one session** that arrive while it is held (a Huawei workout and Strava's copy of it) become one card ("Also recorded by Strava"). The copy is imported after the confirmed one, so it only fills in heart rate, route and so on. A type the athlete picks applies to both.
- **Unanswered cards** are added as they came after 48 hours by the scheduler (`autoConfirmDue`), so a session is never lost because the app was not opened. A card the rules now reject is then discarded rather than retried forever. Discarded is final: the record is never imported again.
- **Phone:**
  - `DetectedActivitiesPrompt` sheet (Review / Add all / Later; "Later" holds for the app session);
  - review screen `/activities/detected`, built like Log the week and the multi-sport log: sport header with a "N TO REVIEW" pill, total-time ring, one entry card per session (what the watch measured on the metric grid, read-only), the sport line opening a sheet with recent sports first plus "More sports", title and note, Add / Discard on each card, and "Add all" pinned at the bottom;
  - "N activities waiting for you" banner on the home screen, the activity history and Settings → Health data, where the setting toggle also lives;
  - a local notification when the background sync finds new sessions.
  - Strings are in English and pt-PT.
- **Checked:** API typecheck and lint; new e2e suite `detected-activities.e2e-spec.ts` (10 tests) plus the existing health sync and scheduler suites; mobile typecheck, lint and unit tests; the review screen in the web build at phone size against a local API with held Huawei + Strava workouts.
- **Not checked:** on a device (the sheet and banner are off on web, which has no health platform), the local notification, and real Huawei/Garmin data. Needs a store build for the native pieces; the API must be deployed with the migration before the app update ships.
- Why Huawei users saw no workouts at all is separate: Huawei Health does not reliably write workouts to Health Connect (it is region-dependent and undocumented). On iPhone it writes them when Workouts is allowed in Health → Apps → Huawei Health. Connecting Huawei Health to Strava is the workaround.

## Live workout screens — 2026-11-30 (branch `codex-ascensis-wearos`)

- The live session (`apps/mobile/src/components/live/LiveSession.tsx`) follows the "Ascensis live workout" designs. It has a sport header with the monochrome emblem and a RECORDING/PAUSED pill, and a clock ring with pause and stop that folds into a compact bar on scroll. Slide to finish sits at the bottom.
- What the ring shows depends on the session:
  - Strength: the rest draining, with −15s, +15s and Skip rest.
  - Following a saved route: progress along it.
  - With a target: target progress.
  - Otherwise: the current minute.
- Distance sports get a metric grid, a route trace and a heart-rate zone card. WOD and other round-based sessions get a +1 ROUND counter that pre-fills the log form.
- Watch link line under the clock:
  - "Connecting to your {watch}…" before the first metrics message.
  - Green "Live from your {watch}" while it reports.
  - Red "not responding" after 20 s of silence while not paused.
- Checked in the web build at phone size (dark and light, English and Portuguese, Running, Strength, WOD, folding on scroll, pause from the bar). Not checked on a device or with a real watch. The phone side can ship as an EAS update.

## Friends see a session in full — 2026-11-29 (branch `friend-session-detail`)

Friends used to get only counts for a shared session (sets, volume, rounds), never which exercises were done, so a WOD's movements were invisible, and a session without a photo could not be opened at all. Now:

- The shared payload (`photoActivity`, used by the feed, profiles and guild feeds) carries `exercises`: working sets grouped by exercise in logged order, without per-set RPE. Feed cards show up to 3–4 (+N more).
- `GET /players/:userId/activities/:activityId` returns one friend's session, photo or not, with the feed's rules: accepted friends only, only when they share recent activities, no notes or heart rate, routes only when shared and trimmed; anything else is a 404.
- New screen `/sessions/[id]?userId=…`: opened by tapping a feed card (feed and Realm tab) or a session without a photo on a friend's profile. Sessions with a photo on a profile still open the photo viewer, which now lists the exercises too. Guild feed posts are not tappable (members may not be friends).

JavaScript and API only: ships with an API deploy and an EAS Update, no new build. Checked: full API e2e (317), typecheck, lint. **Not checked:** the screens on a device.

## Run tracking update — 2026-11-27

Ascensis now has the first live-running slice: native foreground/background GPS tracking via `expo-location`, pause-safe local samples, live distance and pace, route preview, elevation gain, GPS-derived splits, crash/relaunch recovery, and direct route storage on manually logged activities. The running hub now also exposes weighted average pace, rolling eight-week distance/session trends, and recent runs with direct links to their detail pages.

Review fixes (2026-11-29): a pending run only pre-fills the log of the session it came from; live and saved distance share one rule (fixes over 50 m accuracy skipped) and never bridge a pause; splits skip paused gaps; elevation gain uses a 3 m hysteresis band; long sessions are thinned instead of losing their start; GPS samples are written to disk at most every 15 s (and when the app leaves the foreground); the API refuses a route on a type without routes or one whose length disagrees with the logged distance by more than 1.5× (+300 m). Not yet checked on a device: background tracking, the Android foreground notification, and real GPS altitude.

The route/privacy model remains unchanged: the athlete sees the full route, while friend-visible routes are still opt-in and have their ends trimmed. Apple Health and Health Connect remain read-only integrations; imported watch/Strava/Garmin routes continue to use the existing route-import path.

## Start countdown — 2026-11-29 (branch `codex-ascensis-watch`)

Sports timed from the first second start with 3 · 2 · 1 on the phone and the watch, and say so under the Start button: running, cycling, swimming, rowing, wheelchair racing, handcycling, para swimming, HIIT and WOD (`COUNTDOWN_ACTIVITY_TYPES` in the engine; the watch list is checked against it by a test). Strength, walks, hikes, yoga, mobility, matches, combat sports and the rest start straight away. On the phone the countdown buzzes each second, can be tapped to start now, or cancelled; a watch workout started from the phone counts down on the phone only. Checked: typecheck, lint, tests, the watch notice in the simulator. **Not checked:** the phone countdown on screen.

## Saved routes and the watch map — 2026-11-29 (branch `codex-ascensis-watch`)

- **Saving:** "Save route" on any session with a GPS route: your own (whole route), or a friend's in the feed when they share routes (ends trimmed 200 m, same as the feed). Kept in `SavedRoute` (migration `20261130150000_saved_routes`), up to 100 per athlete, under `/routes` (list, detail, save, rename, delete).
- **Attempts and best time:** a session links to the route it followed (`Activity.savedRouteId`), sent by the phone on a phone-recorded run or read from the watch workout's `AscensisRouteId` metadata on the Health import. The best time counts sessions that covered at least 90 % of the route. Deleting a route keeps the sessions.
- **Phone:** Routes screen (from the running hub) with map, distance, climb, best, attempts, rename and delete; "Run it again" opens Start with the route picked. The start screen offers a route for runs on the phone and for distance sports on the watch.
- **Watch:** the phone sends the routes list as one file (WatchConnectivity `transferFile`, newest wins). Start → Route lists them (outline, distance, climb, best). While following one: a "To go" page (distance left, progress rule), a live map page (planned route lavender, ground covered gold, your position), a buzz when you are more than 40 m off for 3 fixes and another when back on, and a buzz at the finish. A route picked on the phone reaches the watch through the application context (used only for a start within 2 minutes). The map page also shows on every outdoor distance workout without a route.
- **Climb:** the watch counts climb from GPS altitude (3 m steps) and saves it as `HKElevationAscended`. The iPhone importer uses that, or works it out from the route's altitudes, for any Health workout.

Verified: API e2e (322 tests, new `saved-routes` suite), typecheck, lint, the watch target and the iOS app build, and the watch screens shown with demo data in the simulator. **Not verified:** route following and the map with real GPS, file transfer to a real watch, and the off-route buzz outdoors. Map tiles need the iPhone nearby or a cellular watch; without them the lines draw on a blank map.

## Apple Watch app — 2026-11-29 (branch `codex-ascensis-watch`)

A watchOS app (`apps/mobile/targets/watch`, added to the Xcode project by `@bacons/apple-targets` on prebuild) records workouts with the watch's sensors for 20 sports, including running, football and basketball. A session can be started on either device:

- **On the watch:** pick a sport. The watch mirrors the session to the iPhone (HealthKit workout mirroring, watchOS 10 / iOS 17), which shows time, heart rate, distance/pace or calories live and can pause, resume or end it.
- **On the phone:** on the start screen, choose "Record on: Apple Watch" (offered once the watch app is installed). The phone wakes the watch app (`HKHealthStore.startWatchApp`), which then records and mirrors as above.

When it ends, the watch saves the workout to Health, tagged with its Ascensis type (`AscensisTypeKey` metadata). The phone then imports it through the existing Apple Health sync, so it is logged once, with the watch's heart rate, distance and route. The phone bridge is the local module `apps/mobile/modules/ascensis-watch` (mirroring handler installed at launch via an app-delegate subscriber). The watch sport list is checked against the engine and HealthKit by `apps/mobile/test/watch-sports.test.ts`.

Verified: the watch target and the full iOS app compile for the simulator. **Not verified:** anything at runtime. Mirroring, `startWatchApp`, live heart rate and the Health import need a real iPhone with a paired Apple Watch. Signing needs `ios.appleTeamId` (or EAS credentials) and a provisioning profile for `com.ascensis.reality.watchkitapp`. Wear OS: see the next section.

## Phone GPS for distance sports; seated strength sets — 2026-11-30 (branch `codex-ascensis-wearos`)

Recorded on the phone, walking / hiking, cycling, wheelchair racing and handcycling now track GPS like running: live distance, route trace, saved routes to follow, and the distance, route and elevation carried into the log form (`PHONE_GPS_TYPES` in `stores/liveActivity.ts`). Bike and handbike show average speed (km/h or mph) instead of pace (`SPEED_TYPES`), on the phone and in the watch console. Seated strength now gets the sets editor and rest timer live, like the other lifting sports. The API already accepted routes for these sports, so nothing changes there. Typecheck, lint and tests pass; not yet tried on a device outdoors.

## Same session from several sources — 2026-11-30 (branch `codex-ascensis-wearos`)

A Garmin runner's sessions reach Ascensis through the health platform: Garmin Connect, and/or Strava (fed automatically by Garmin Connect), write the workout to Health Connect or Apple Health, and the app imports it from there. There is no direct Strava or Garmin connection yet; `integrations/external` is OAuth scaffolding only.

- When one run arrives more than once (recorded on the phone and by the Garmin, or Garmin's copy and Strava's), only the first counts. That was already so; the later copy was kept as a duplicate and its measurements were lost.
- Now a health-sync duplicate fills in what the kept session lacks: average and max heart rate, climb, power, per-km splits, distance if it had none, and the GPS route if it had none. Nothing the kept session already has is changed (the phone's distance stays). Evidence and records are worked out again. `fillFromDuplicate` (engine), `ActivitiesService.enrichFromDuplicate`, `HealthController.fillRoute`; the sync summary has a new `enriched` count, shown in Settings → Health data.
- Health syncs only; CSV and edition imports still just skip duplicates.
- Ascensis keeps no calorie figure for sessions, so a Garmin's calories are not imported.
- Copies already stored as duplicates before this change are not revisited.
- Live data from a Garmin during a phone-recorded run (heart rate over Bluetooth) is not supported.
- Tests: `packages/engine/test/duplicate-fill.test.ts`, and the phone + Garmin + Strava cases in `apps/api/test/integrations.e2e-spec.ts`. Not checked with a real Garmin, Garmin Connect or Strava.

## Route maps for friends and share cards — 2026-11-30 (branch `codex-ascensis-wearos`)

- Friends feed: a friend's shared route is now a still map preview (Android uses lite mode, a static image) instead of the shape alone; tapping it opens a full-screen map to pan and zoom. Still only when they switched on Settings → Privacy → Share route maps, and still the trimmed route. Where the build has no native map (or no Android Maps key) it falls back to the shape. `RoutePreview` in `RouteMap.tsx`, used by `ActivityPost` in the feed; profile and guild cards keep the small shape thumbnail.
- Share cards: the route's ends are trimmed on every card style (the poster style used to draw the full route). `shareDataFromDetail` trims once; the photo sticker no longer trims a second time.
- Not checked in the app: neither has been looked at on a phone or simulator.

## Wear OS app — ring redesign — 2026-11-30

The sport ring on Wear OS and Apple Watch: no line behind the icons, the gold Ascensis emblem in a smaller centre (so the enlarged selection keeps clear of it), and the sports glide round on a spring with the gold passing from one to the next. Checked on the Wear OS emulator (turning) and the Apple Watch simulator (at rest; crown turning not watched).

## Wear OS app — 2026-11-29 (branch `codex-ascensis-wearos`)

A Wear OS app (`apps/mobile/wear`, Kotlin and Compose for Wear OS) records the same 20 sports as the Apple Watch app, with Health Services (`ExerciseClient`): heart rate, calories, and for running, walking and cycling distance and an outdoor GPS route. A session can be started on either device:

- **On the watch:** pick a sport. The watch streams time, heart rate, distance and calories to the phone over the Wearable Data Layer (`MessageClient`), about once a second. The phone shows them on the start screen and can pause, resume or end the workout.
- **On the phone:** on the start screen, choose "Record on: Wear OS watch" (offered once the watch app is installed, found by its `ascensis_watch_app` capability). The phone opens the watch app with `RemoteActivityHelper` (`ascensis-wear://start?type=…&outdoor=…`), which then records and streams as above.

When it ends, the watch sends the whole workout (heart-rate samples, route, pauses, totals) to the phone as a Data Layer item, which is kept until the phone is in reach. Health Services does not write to Health Connect, so the phone does: an exercise session (with its route and pause segments) plus heart rate, distance and active calories. Every record's client id is `ascensis-watch:<typeKey>:<session id>`, so a repeated write replaces rather than duplicates, and the Health Connect import reads the Ascensis type from it (several sports share a Health Connect type; mobility has none in the engine and would otherwise import as stretching). The workout then comes into the log through the existing Health Connect sync, once. If Health Connect write access is missing, the phone keeps the workout and writes it on a later launch.

The screens follow the Apple Watch redesign (`e14a21e`, `targets/watch/Theme.swift` and `Views.swift`), in the app's dark palette, gold ring and lavender accent (`wear/.../Theme.kt`):

- **Sport ring:** the sports sit on a ring, turned with the rotating crown or bezel (or a vertical drag). The chosen sport sits at three o'clock in gold, and the centre circle names it with "ASCENSIS" and "START".
- **Before starting:** Outdoor/Indoor (running, walking and cycling only) and Start as 62 dp round buttons, then a 3-2-1 countdown in a filling gold ring. A workout the phone starts skips the countdown.
- **Recording:** vertical pages turned with the crown, each with the same frame: status (RECORDING in gold, PAUSED in lavender), active time, one big thin number, then distance or energy, a pause button and heart rate. When paused, the bottom row offers End (asks to confirm) and Resume. Distance sports show average pace, current pace (last 30 s), heart rate with a five-zone bar, distance and the route drawn in gold. Other sports show heart rate, energy and time. Wear OS draws no page dots, so the app draws small ones on the right.
- **Summary:** session complete, time, distance, average pace, average heart rate, energy, and a gold Done pill.
- **Live route on the phone (both watches):** during an outdoor distance workout, the watch adds its route so far (the thinned route it draws, as an encoded polyline, a few hundred bytes) to the metrics message every 5 s when it changed, and at once on pause, resume or a phone ping. The phone keeps the latest one (`watchLiveRoute` in the live-activity store) and the start screen's watch console draws it like a phone-recorded run (gold line, no map). Checked: the Wear OS and Apple Watch encoders give exactly what the engine's `encodePolyline` gives (`wear/src/test/.../PolylineTest.kt`, the same string pinned in `watch-sports.test.ts`, and the Swift encoder run against it); on the emulator, with simulated GPS, the watch sent the route every ~5 s, growing, and on pause; the Apple Watch sources type-check for watchOS 10. Not checked: the phone receiving and drawing it (no paired phone).
- **Merged with `codex-ascensis-watch` (2026-11-29, at 341aaf1).** Wear OS follows the same 3-2-1 rule (only running, cycling, rowing and HIIT count down; checked in `watch-sports.test.ts` and on the emulator). Saved routes came to Wear OS next (below). The running console's "Live from …" line now names the watch recording it (and is hidden for phone runs); a watch-recorded run draws the watch's live route there.
- **Saved routes, route following and the live map on Wear OS (2026-11-30).** Same behaviour as the Apple Watch:
  - *Sync:* the phone's `watch.syncRoutes` puts the routes list in a Data Layer item (`/ascensis/routes`, newest wins, delivered when the watch is next connected); the watch keeps a copy in a file and re-reads the item on launch (`wear/.../Routes.kt`, `PhoneListener`).
  - *Starting:* on the watch, the pre-start screen shows a Route button when the sport has saved routes (same foot-sport families as the phone); picking one starts it (with the countdown where the sport has one). From the phone, the chosen route rides in the deep link (`&route=<id>`). A route is always recorded outdoors.
  - *Guidance* (a port of the Apple Watch `RouteGuide`): distance to go, progress only moving forward, off route after 3 fixes past 40 m and back after 3 inside 25 m (each with a buzz), finished near the end after 90 % of the distance (a longer buzz). Pages while following: To go, Map, then the usual ones; otherwise the Map replaces the old route page.
  - *Map:* Google Maps (maps-compose 7.0.0, the last release on this project's Kotlin 2.2) in a muted night style, planned route in lavender, ground covered in gold, map gestures off so swipes turn pages. It uses the same `GOOGLE_MAPS_ANDROID_API_KEY` as the phone app at build time; without it the page draws the lines on a plain background (like the phone's `RouteMap`).
  - *Climb:* Health Services' barometric `ELEVATION_GAIN_TOTAL` when the watch has it, else GPS altitude with the phone's 3 m band; shown in the summary with the route name and "New best on this route".
  - *Attempts:* the phone tags the Health Connect session `…:route:<routeId>`; `provider.android.ts` reads it into `savedRouteId`, which the API already links. The Android import now also computes climb from the route's altitudes (for every Health Connect workout).
  - *Texts:* the routes screens and the sport page name the phone and Wear OS watch on Android.
  - Two fixes found on the way: progress now only advances from fixes on the route (a GPS jump far away matched the nearest segment and pushed progress ahead for good; the Apple Watch had the same logic and gets the same fix), and the watch service no longer stops itself when its "recover a workout" check finds nothing while a start is arriving (a cold start from the phone's deep link failed with "Job was cancelled").
  - Checked: watch unit tests (polyline, guide, loops, payload), the JS cross-checks (foot sports in all three apps, the route tag against the import's pattern, the paths), and on the emulator with a test routes file and Health Services' simulated run: the Route button and list (running shows running and hiking routes, not cycling), a cold start from the deep link with a route, progress, off route after a detour and back on after rejoining, the no-key map page (planned route, ground covered, position, off-route pill) and the summary with the route name. **Not checked:** completion (the simulator's distance is only ~77 % of the ground its GPS track covers, so the 90 % rule never fires there), climb (the simulator's elevation gave 854 m in 1 km), the sync and the deep link from a real phone, Google Maps tiles (no key in this build), the buzzes on a real watch.
- Heart-rate zones use 220 − age. Wear OS has no date of birth, so the phone sends it from the athlete's Ascensis profile (`birthYear`, via `watch.setMaxHeartRate` in `watchBridge.ts`, Android only). The watch keeps it for later workouts and falls back to 190.
- Sport and control icons come from Material Icons Extended, standing in for SF Symbols; tennis and padel share one. R8 strips the unused icons from release builds.

How it fits together:

- The phone side is an Android implementation of the existing local module `apps/mobile/modules/ascensis-watch` (`android/`: `AscensisWatchModule`, `WearSessionCenter`, `WatchListenerService`, `HealthConnectWriter`), with the same events (`metrics`, `state`, `ended`, `availability`, `error`) and functions as iOS, so `src/services/watchBridge.ts` works as it is; its only Android addition is sending the max heart rate. `index.ts` now loads the module on Android too; there `start` takes the Ascensis type key and first asks for Health Connect write access. The start screen names the devices per platform (Wear OS / phone / Health Connect instead of Apple Watch / iPhone / Apple Health), with Portuguese strings.
- The Health Connect permission screen also asks for write access (exercise, heart rate, distance, active calories, exercise route) when the watch app is installed; existing users are asked once (`hasUnaskedTypes`). The permissions are declared in `app.json`.
- `plugins/withWearApp.js` includes `apps/mobile/wear` in the generated Gradle build (`:wear`), and passes the phone's application id to it: the Data Layer only connects apps with the same id and signing key. Debug builds use the phone's debug keystore. The watch version code is the phone's plus 1,000,000, so both can ship in one Play release. Build the watch app with `./gradlew :wear:assembleDebug` in `apps/mobile/android`.
- `apps/mobile/test/watch-sports.test.ts` now also checks the Wear OS list (`wear/.../Sports.kt`) against the phone's (`sports.ts`), each Health Connect type against the engine's `healthConnectTypes` (mobility is the one documented exception), that the phone writer knows every type, that the Health Services type matches, that the tag the phone writes is the one the import reads, and that every sport has an English and Portuguese name on the watch.

Verified: after `expo prebuild -p android`, the phone app (`:app:assembleDebug`, arm64) and the watch app (`:wear:assembleDebug`, and `:wear:assembleRelease` with R8 and release lint, unsigned) build; both APKs have the same application id and signing certificate; the merged phone manifest has the listener service and the Health Connect write permissions. The mobile tests (39), engine tests (309), mobile type check and lint of the changed files pass. **Verified on a Wear OS 6 emulator** (round, 454×454, API 36), the watch app alone with Health Services' synthetic sensor data: the sport ring and its rotary input (one sport per crown step), the pre-start screen (Outdoor/Indoor only for distance sports), the four runtime permissions (including `health.READ_HEART_RATE` on API 36), the 3-2-1 countdown, the exercise starting, all five distance pages (average and current pace, heart rate with zone, distance, route) and the three others (heart rate, energy, time) turned one page per crown step, pause, the End confirmation, the summary with real totals, and the workout coming back after the app's process was force-stopped mid-session. Layout fixes made from what the screens showed: ring radius (selected sport was clipped at the round edge), centre text size, crown sensitivity, padel's icon (it duplicated tennis), status and bottom row inset from the round edge, the zone label placed beside the number, and the summary rewritten to centred, stacked stats. **Still not verified:** anything involving the phone (the emulator had no paired phone): phone↔watch messaging, `RemoteActivityHelper` opening the watch app, the Data Layer item reaching the phone while the app is closed, writing to Health Connect (including the route and pause segments) and the import picking the tag up; nor a real watch (sensor and GPS accuracy, the feel of a physical crown or bezel, the ongoing-activity chip, battery). Known gaps: heart-rate and route samples recorded before the watch app's process is killed mid-workout are lost (totals are recovered); on Android the session's duration in Health Connect is wall time including pauses (pauses are marked as segments); a release needs the watch app signed with the phone's upload key and added to the Play listing as a Wear OS form factor. The iOS build was not rebuilt for this change (the iOS code paths in `index.ts` are unchanged).

## Checks

| Check | Result |
| --- | --- |
| Engine unit tests | 132 passed |
| API unit tests | 9 passed |
| API integration tests (real PostgreSQL) | 91 passed, 7 files |
| Type checking (engine, API, mobile) | clean |
| Linting (oxlint for engine and API, ESLint + Expo config for mobile) | clean |
| Migrations | Four migrations (schema, contemporary outfits, profile photos, public profile controls) applied from zero to an empty database on every integration run; migrated database has no drift from the Prisma schema; constraints, cascades and indexes asserted |
| App walkthrough (web build against the real API) | Completed — see below |
| Native iOS build (simulator, debug) | Builds with 0 errors, installs and launches; only the welcome screen was observed |
| Native Android build | Phone app and Wear OS app build (debug; watch release with R8, 2026-11-29). Watch app run on a Wear OS 6 emulator alone; phone app not installed, pairing and Health Connect write not run |

Integration tests cover: registration, sign-in, refresh rotation and reuse detection, sign-out, password change, account deletion; ownership of every private resource (404 for others); staff-only routes; the full activity lifecycle including edit and delete with XP, evidence, records, quests and challenge rewards reverting; assessments, self-report caps, bodyweight rules, belts; ranks, classes and evolution; quests including claim and revocation; friends, guilds (scaled goals, leagues and weekly settlement, streaks, duels, group sessions, join requests, cheers, feed, creator-club links), rivalries (with settlement), challenges, leaderboards, realms, heroes; notification preferences and push-token ownership; profile photo upload, metadata stripping, replacement, removal, export and deletion; health sync idempotency, cross-source duplicates and purge.

## App walkthrough

Performed in the browser build of the app against the running API and database, with an account created for the purpose:

1. Welcome → sign-up → session restored after reload.
2. Onboarding (story intro, profile, disciplines) → character creation with live portrait.
3. Dashboard at the documented baseline: Overall Power 1,225, Dormant, level 1.
4. Logged a 5 km run through the form: server validated it, +39 XP, power 1,225 → 1,609, "The First Step" completed.
5. Claimed the quest: XP paid, achievement celebration shown.
6. Logged a strength session with the sets editor: second session of the day paid at half rate, level 2 reached, rank **Stirring** earned with its celebration.
7. Opened every screen (dashboard, quests, realm, character, attribute detail, power and rank, calculation history, records, assessments, milestones, evolution, classes, appearance, achievements, challenges and creation, guilds and creation, rivalries and creation, leaderboards, heroes, codex, friends, profile, settings, health data, notifications, activity history): all load from the API with no runtime error.

Not exercised by hand in the UI (covered by integration tests at the API level only): guild membership flows, rivalry acceptance and settlement, challenge invitations, evolution, class selection, account deletion.

## Implemented

**Engine** — activity validation and duplicate detection; evidence scoring with reference groups, bodyweight normalisation, bounds and self-report caps (65 assessment types); derived evidence and personal records from activities; three attribute layers (8 core, 41 specialization across 10 disciplines, 4 lifestyle) with current / peak / mastery, confidence and freshness; Physical, Specialization and Overall power with an inspectable breakdown; XP rules and level curve; ten ranks with eligibility; potential; nine forms and six classes; reassessment triggers; rediscovery; quest objectives and safety guardrails; fair-comparison helpers; seed content (26 quests, 30 achievements, 6 heroes, 5 realms, 10 lore entries).

**API** — 100 endpoints: authentication with rotating refresh tokens; profile, onboarding, export and deletion; character, class, evolution, titles; activities with atomic recalculation; assessments and milestones; progression read models and audit history; quests, collective goals, achievements; friends, guilds, rivalries, challenges, leaderboards, realms, heroes; codex and staff content management; notifications with preferences and Expo push delivery; health sync.

**Mobile** — 46 screens covering all nineteen areas in the brief; design system and icon set; vector character portrait with appearance editor; celebration overlay for milestones; activity logging in two taps with a sets editor, sleep and nutrition forms; offline outbox for activity logs; Apple Health and Health Connect providers; push registration; profile photo from the library (square crop, 512px JPEG), shown on the dashboard, profile, player cards, friends, leaderboards and rivalries, with the character portrait as fallback.

## Implemented but not verified on a device

These are written against the real libraries' type definitions and compile, but have **not** been run where they can actually work. Treat them as untested until someone does.

| Area | What has not been verified |
| --- | --- |
| **Apple Health** (`services/health/provider.ios.ts`) | Requesting HealthKit authorization and reading workouts, sleep, water and resting heart rate on a real device or simulator with data. Needs a development build; cannot run in Expo Go or the browser. |
| **Health Connect** (`services/health/provider.android.ts`) | Everything on Android: permission flow, reading sessions, aggregates. No Android build was made. |
| **Push notifications** | Obtaining an Expo push token needs a physical device and `EXPO_PUBLIC_EAS_PROJECT_ID`; server-side delivery needs `PUSH_ENABLED=true`. The server path is covered up to (not including) the call to Expo's service. |
| **Offline outbox on native** | Verified in the browser build's code path only by reading; the file-system branch has not been run on a device. |
| **Haptics, safe areas, keyboard avoidance, native modal presentation** | Web cannot show these. |
| **Choosing a profile photo** | The picker, square crop and JPEG conversion (`services/photo.ts`) have not been run on iOS or Android, nor completed in the browser. Upload, storage and display were verified with a JPEG sent straight to the API. |

The server side of health sync (validation, idempotency, duplicate handling, attribution, purge) *is* integration-tested.

## Native builds

iOS: `expo run:ios` generated the native project from `app.json` (HealthKit entitlement and usage strings, notifications, splash, icons), compiled it with Xcode 27.1 with 0 errors — including the HealthKit and Nitro native modules — and installed it on an iPhone 17 Pro simulator. The app launched, loaded its bundle from Metro (2,251 modules) and rendered the welcome screen with the custom fonts and vector art. **Nothing beyond that first screen was driven on the simulator**: sign-in, logging and the HealthKit permission flow remain unexercised on native.

Two things to know when building on this machine:

- CocoaPods fails with `Unicode Normalization not appropriate for ASCII-8BIT` unless the shell has a UTF-8 locale. Run builds with `LANG=en_US.UTF-8`.
- `ios/` and `android/` are generated (Continuous Native Generation) and git-ignored. Change native settings in `app.json`, not in those folders.

Before a store build: set real bundle identifiers if `com.ascensis.app` is not the one you own, configure signing, create the EAS project, and add `eas.json`.

## Known limitations

**Game design**

- **No age grading.** Scores adjust for the reference group (sex) but not for age. A 55-year-old is scored on the same tables as a 25-year-old. Leaderboards mitigate this only through rank brackets. The assessment definition has room for an age factor; none is implemented.
- **Benchmarks are judgement calls.** The tables are plausible reference points, not validated norms. They should be reviewed by a qualified coach or sports scientist before commercial launch, and the app already says the scores are game scores.
- **Skill attributes rest on ratings.** Grappling, Fight IQ, ball mastery and similar have no objective test; they come from self-ratings capped at 65 until verified by staff. Until a coach-verification flow exists, combat and ball-sport athletes will see lower discipline power than runners or lifters with timed, measured results. This is honest but will feel uneven.
- **Rank uses peaks from different times.** Rank power combines the best validated result of each attribute across all time, so it can reflect a profile never held all at once. This was chosen so that changing sport never costs a rank; current standing uses current values.
- **Flagged data needs a reviewer.** Unusual entries are held at reduced weight until a staff member accepts or rejects them through the API. There is no review UI and no queue.
- **Nutrition is logging only.** Meals are free text with optional macros; there is no food database, barcode scanning or calorie target, by design for now.

**Verification of results**

- "Verified" results exist in the model and in ranks 9–10, but the only way to verify is a staff endpoint. No federation, timing-system or competition integration exists. Ranks Zenithbound and Apex Ascendant are therefore unreachable without manual staff action.

**Platform**

- **In-process scheduler.** Every 15 minutes (one instance holds a lease) it refreshes athletes whose calculation is from an earlier day (daily for those who opened the app in the last 14 days, weekly for the rest, always both sides of a rivalry that is due), trims tables that only grow once a day (`RetentionService`: expired tokens, old history, logs), settles due rivalries and sends reminders: at most one each evening (expiring XP, a quest nearly done, a puzzle streak of 3+ days, or XP waiting), a Monday-morning recap, and a push when a rival takes the lead. Each send is logged per local day (`ReminderLog`), athletes on a pause are skipped, and only athletes with a registered device are considered.
- **No realtime.** No websockets; screens refetch after writes and on pull-to-refresh.
- **Recalculation loads all of an athlete's activities.** Fine for thousands of rows; at larger volumes mastery should become an incrementally maintained ledger.
- **Profile photos are stored in PostgreSQL** (about 50–120 KB each) and served at `/photos/:id`, a random id per upload, without sign-in so images load without headers. There is no report button or moderation queue yet.
- **Staff tooling is API-only.** Content management has endpoints but no admin interface.
- **No email.** No verification, no password reset. A forgotten password cannot currently be recovered.
- **No localisation.** UI strings are English literals.
- **Units.** A metric/imperial preference is stored but the interface shows metric.
- **Web is a development convenience.** Tokens fall back to `localStorage` there; it is not a hardened target.
- **Timezones.** The athlete's calendar day comes from a stored UTC offset set at registration and per activity; it does not follow daylight-saving changes automatically.

**Art**

- The app now ships original painted Human, Wakened, Stoneblood, Galeborn and Emberheart masculine portraits, three painted benchmark heroes, plus Human and Wakened full-body references. Responsive vector fallback remains for ungenerated forms and editor previews. The remaining race and specialization artwork is intentionally not generated yet; see [ART_PIPELINE.md](ART_PIPELINE.md).

**Process**

- The whole codebase went in as a single initial commit on `main` (2026-11-10). Generated native folders (`ios/`, `android/`), `.env` files and build output are git-ignored.
- Dependency versions are the current releases at the time of writing (Expo SDK 58, React Native 0.88, NestJS 12, Prisma 7.10). Prisma's CLI refuses `migrate reset` when run by an AI agent; the integration tests were designed around that by creating a throwaway database per run instead of resetting one.

## Deployment configuration

The Expo project is linked to `@drethesilva/ascensis` (EAS project ID `672974c4-5021-4c79-a1bd-06315668a47d`) and build profiles are defined in `apps/mobile/eas.json`. Production builds still require `EXPO_PUBLIC_API_URL` to be supplied through EAS environment variables.

`render.yaml` defines a production NestJS API and PostgreSQL database with migrations on startup and push delivery enabled. The Render service still needs to be created from the GitHub repository, with `EXPO_ACCESS_TOKEN` supplied as a secret. The mobile production profile must point to that deployed API before store submission.

## Suggested next steps

1. Run the iOS development build on a device with Health data and verify the Apple Health sync end to end; then the same for Android and Health Connect.
2. Have the benchmark tables reviewed; add age grading.
3. Commission the first character reference sheets and register portraits in the manifest.
4. Add email (verification, password reset) and an EAS project for push.
5. Build the staff console: flagged-data review, result verification, content editing.
6. Move mastery to an incremental ledger.

## Recent sports first; WebP art; start-live audit — 2026-11-30
- Start live opens on the athlete's most recent sport (a sport passed in the link or a manual tap wins), and recent sports lead the quick list and "show all" (`src/lib/recentSports.ts`, tests in `test/recent-sports.test.ts`).
- The phone sends the last 8 watch sports to the watches: Wear Data Layer `/ascensis/recent`, WatchConnectivity applicationContext `recentSports` (merged, keeps `pendingRouteId`). Both watches order their sport pickers recent-first and remember locally what was started on the wrist (`wear/.../RecentSports.kt`, `targets/watch/Sports.swift`).
- Art converted to WebP: 26 crest/fantasy PNGs 40.7 MB → 2.3 MB; 62 sport headers 1.6 MB (`components/art/sportHeaders.ts`, not imported yet, so not bundled). `assets/images/icon.png` stays PNG.
- Start-live UX audit (design canvas, board "Start live — UX audit and 2026 trends"), all findings built:
  - Fixed start bar (Screen footer) with a readiness line: GPS state from `lib/gpsReadiness.ts` (listens only before start, only if location is already allowed; ready under 20 m), or "<watch> paired", plus the countdown note.
  - Sport hero: `sportHeader()` art (dark/light) and "Last time · distance · time · weekday", or "Your first … session".
  - Up to 7 sports (recent first) and an "All sports" sheet with search; record-on is a Segmented control remembered per sport (`lib/recordOn.ts`, SecureStore/localStorage).
  - Optional target (30/45/60 min; 5/10 km or 20/40 km for rides, 3/6 or 10/25 mi): `LiveTarget` saved in the live session, shown as a progress bar while live (phone and watch sessions).
  - "Free run" / "Free ride" / "No route" by sport; 37 PT strings for the live console, start bar, target and sheet; the begin note shows only while the log is empty.
  - Chips get a hit slop up to 44 pt; the countdown's Cancel is no longer nested inside the tap-to-start button.
  - Motion (Reanimated, `motion` presets, so the system reduce-motion setting applies): sport photo cross-fades and the caption rises in on a sport change; sport and target chips fade and reflow; the readiness line fades on change and its dot pops in, breathing while GPS searches (still with reduce motion); the target bar glides between values.
  - Checked in the web build (dark, light, Portuguese, sheet, wheelchair racing, a 30-min target live, photo cross-fade measured at about 40/40 % at 120 ms). Not checked on devices, with real GPS, or with a paired watch.
  - Local dev reads `@ascensis/engine` from `dist`: run `pnpm engine:build` after editing `pt.ts`, or new strings show in English (release builds already rebuild it).
- Not verified on devices; AscensisWatchModule.swift not compiled outside Expo.
