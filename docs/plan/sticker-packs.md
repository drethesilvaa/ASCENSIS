# Sticker packs: audit and plan (2026-12-11)

Question: we have many mascot stickers. Can we sell them as packs, and what would a buyer actually *do* with them?

Short answer: a pack of images with no job in the app will not sell. A sticker earns its price when it does something: reacts to a friend, decorates a share, says how a session felt, or shows off what you earned. Build those jobs first, then sell packs on top of them. The biggest win is probably not the sale. Every sticker that leaves the app in a story or a chat is free advertising.

## 1. What exists today

| Set | Where | Count | Used for |
|---|---|---|---|
| Reaction mascots | `apps/mobile/assets/stickers/reactions/*.webp` (192px) | 6 | Kudos tray, kudos button, reaction count (`Kudos.tsx`) |
| Mood mascots | `apps/mobile/assets/stickers/moods/*.webp` (192px) | 6 | Cycle day sheet mood row and calendar (`MoodPicker.tsx`) |
| Marketing set, sports | `~/Documents/Ascensis/ascensis-marketing/stickers/final` | 12 (basketball, BJJ ×4, cycling, football, racket, running, strength, striking, swimming) | Not in the app |
| Marketing set, moods | same folder | 14 (chill, coffee, determined, exhausted, guilty, hungry, hyped, lazy, matcha, nervous, PR, proud, rest day, sore) | Not in the app |
| Print files | `print-5x5cm`, `print-solid` (+ 4 logo prints), A4 sheets with cut lines | 26 + 4 | Physical stickers |
| Data share stickers | `components/share/` | ~20 designs | Transparent PNG of a session for Instagram stories |

Money side: the app is a €1.99 paid download. RevenueCat is wired up for subscriptions only (Coach, Organisations). There is no one-off in-app purchase yet.

## 2. Audit findings

**Product**

1. **The 26 best stickers aren't in the app at all.** The marketing set is better and much broader than the 12 in-app ones, but nobody can use it.
2. **Two mood sets, two jobs.** The app's 6 (happy, calm, tired, low, irritable, anxious) belong to cycle tracking, where emotional states matter. The marketing set's 14 (sore, hyped, rest day, PR and others) are *session vibes*. Keep them separate; don't merge them (corrected after review).
3. **The "ASCENSIS" wordmark is baked into every marketing sticker.** That's right for print and for anything that leaves the app. Inside the app it's noise: you'd be reacting to a friend with an ad. Only the clean version goes in the app; share images are branded by the summit mark the data sticker already carries. The branded PNGs are for print.
4. **Reactions are a fixed list in the API.** `REACTION_EMOJI` in `apps/api/src/modules/activities/reactions.ts` is a `z.enum`, so adding sticker reactions needs an API change. It can be additive: new keys, each with an emoji fallback so old builds still show something.
5. **No collection surface.** There's nowhere to see "my stickers". The RPG layer (trophies, ranks) gives you a natural place for one, but none exists.

**UI/UX**

6. **The share sheet only shows data stickers.** You can't put the mascot next to your stats. Strava and the overlay apps (Relay, StatShot, Picstat) compete on that data sticker. A mascot that reacts to your session is something they don't have.
7. **The kudos tray is a single row of six.** It has no room for packs, recents or a "more" button.
8. **Small code issue:** `StickerGrid.tsx:43` calls `expo-haptics` directly. The project rule says to use `tick` from `cycleHaptics.ts`.

## 3. What competitors do well

| Who | What they do | What to take |
|---|---|---|
| **Strava** | Transparent "stats stickers" for Instagram stories: copy, save or send straight to Stories. The user brings the photo. | You already match this. The gap is personality: their stickers are only data. |
| **Relay, StatShot, Picstat, FitStory** | Whole apps that exist just to make workout overlays look good, some paid | People care a lot about good-looking shares. Your edge: a mascot next to the stats. |
| **Finch** | The mascot's clothes and items are bought with currency *earned* by doing self-care. The money comes from the subscription, not the cosmetics. | Earn first, buy second. Collecting keeps people coming back. Paying speeds it up. |
| **Duolingo** | Physical sticker packs, 15 die-cut vinyl stickers for **$9.95**, one pack per character, plus a large merch line and pop-up stores | The mascot as a lifestyle brand. Your print files are already made. |
| **iMessage / WhatsApp sticker apps** | Paid packs at $0.99 to $5.99, or free with coin purchases | A cheap channel, but there's little evidence anyone makes real money from standalone packs. Use it for reach. |

## 4. Trends worth acting on

- **Story overlays are their own category.** Several apps launched in 2025–26 just to make Strava overlays prettier.
- **Earned and collectible beats bought.** Cosmetics that prove you did something carry more status than ones you paid for. This fits Ascensis exactly.
- **Personalised stickers.** "AI sticker from your selfie" apps are selling well. Your version can be honest and rule-based: the mascot wearing *your* belt colour, *your* rank or *your* sport.
- **Animated stickers.** Expected on WhatsApp, Telegram and iMessage. A natural premium tier.
- **Physical merch from a digital mascot** (Duolingo). Good for events, gyms and creator kits.
- **Seasonal drops.** January resolutions, summer and race season sell time-limited packs ("2027 Resolution pack").

## 5. Use cases: what a user can do with a sticker

Ranked by value. Revised after two review rounds (2026-12-11, see section 10).

1. **Decorate a share (the strongest).** A mascot on the session's story sticker, picked for the session (a record → *PR*, leg day → *sore*, a long run → *exhausted*). Every session vibe is free forever: this is the growth loop.
2. **Earn and collect.** Sport stickers come from training that sport, shown in a sticker book: a visual history of the athlete's sport over the years.
3. **React to friends.** More reactions in the tray.
4. **Profile flair.** Pin up to three stickers on your profile.
5. **Physical stickers** at gyms and open mats, and for active users who ask for them.
6. **Chat outside the app** (iMessage, WhatsApp). Later.

"Say how the session felt" is not a separate step for now: choosing the mascot on the share sheet *is* that input. A dedicated step after logging is only added if the suggestions miss often (see phase 3). It adds friction to the core logging flow.

## 6. Principles (non-negotiable)

1. **Progression can't be bought.** Premium sells expression (sunglasses, animated celebration, a Christmas outfit), never achievement (a PR, a belt, a rank). No paid sticker looks like an earned one.
2. **Every sport is represented.** Ascensis is multi-sport, including adaptive sports.
3. **Collection before money.** Nothing paid until the share check (phase 3) passes.
4. **Never take back what was given.** Phase 1 offers only the session vibes, which stay free forever. Sport stickers first appear when they can be earned (phase 2), so nothing given away for free is later locked.

## 7. Model

| Tier | Contents | How |
|---|---|---|
| **Free** | 14 session vibes, 6 reactions, 6 cycle moods (cycle moods are a separate set for cycle tracking) | Always |
| **Earned** | One base sticker per sport, variants up the practice ladder, signature trophies, events | Training, granted by the API |
| **Premium** | Animated, seasonal, outfits, Supporter pack | €0.99–1.99, only after phase 3 |

**How earning works (from the code):**
- Every sport family (33 of them) already has a practice trophy ladder `practice_<family>_<tier>`: Starter at 10 days, Regular at 50, Devotee at 150 and Lifer at 400 (`PRACTICE_TIERS` in `config/sportFamilies.ts`).
- **10 days is too far away for the first sticker**: a new user would see only silhouettes. So the **base sticker** unlocks with the **first logged session** of that sport, and the ladder unlocks the variants. The rule lives in the engine and the API decides, never the app. Because this is a new engine rule, update `docs/PROGRESSION.md` and bump the engine version.
- **Rarity** = the existing tiers (first session, Starter, Regular, Devotee, Lifer, then signature trophies and events). That reuses words the app already has and avoids loot-box language like "Epic" and "Legendary". Store it as metadata from the start; showing it in the UI can wait.
- **Ownership is computed, not stored:** a sticker is owned if *any* of its rules is met (several trophies can grant the same sticker). If a trophy is re-granted or recalculated, it is simply re-checked; nothing is deleted. Only premium purchases need their own record.
- **Catalogue:** one data list in the engine (id, kind, sport, rule, rarity, premium yes or no, file). Screens read from it instead of hard-coding stickers. Phase 1 ships it with only the vibes.

## 8. UI/UX design

**Share sheet (phase 1):**
- A "Mascot" row under the data stickers. **The suggested mascot is pre-selected**; "None" is always one tap away. If people remove it, that's an honest signal.
- **Three fixed layouts**, no dragging: *Peeking* (over the top of the stats), *Corner* (bottom corner), *Companion* (beside the main number). The layout always looks intentional, and both are exported as one transparent PNG.
- **One set of art in the app:** only the clean WebPs. The data sticker already carries the summit mark, so the mascot needs no wordmark of its own (that avoids double branding). The branded PNGs stay in the marketing folder, for print only.
- **Size:** 384px WebP, enough for ~300px on a 1080px story. Estimate (not measured): the 192px stickers are about 9 KB, so 384px is roughly 25–35 KB, and 14 vibes ≈ 0.5 MB in the over-the-air update.

**Sticker book (phase 2):**
- Profile → Stickers, grouped by the trophy room's sections. Earned stickers in colour; locked ones as silhouettes with the path ("Log one climbing session", "6 more BJJ days").
- **Existing users:** on update, everything they already qualify for is granted **silently**, with one banner: "You have 9 stickers from your training". After that, a "New sticker" card appears **only** for newly earned stickers. Remember on the device which stickers were already shown.
- Tap one to see it large: "Use in share", "Pin to profile".

**Kudos tray (phase 4):** long-press for a larger tray with recent stickers first.

## 9. Phases

| # | What | Size | Notes |
|---|---|---|---|
| 0 | Clean 384px WebP of the 14 vibes. **Art brief** for the missing sports (see below) | S | Art; the brief can run in parallel |
| 1 | Sticker catalogue in the engine (vibes only) + mascot on the share sticker: pre-selected suggestion, 3 layouts, tracking | S–M | Over the air; in the `activity_shared` event: `mascot`, `suggested`, `outcome` (kept / swapped / removed) |
| 1b | Local print run (~€100), gyms and open mats, opt-in form for active users | S | No code |
| 2 | Earned sport stickers (base on first session, variants by tier) + sticker book + silent backfill | M | Engine rule → `PROGRESSION.md` and version bump; API returns owned stickers (additive); pt-PT strings. Can ship while phase 3 runs |
| 3 | **Share check, 4 weeks after phase 1** | — | Pass bar below |
| 4 | More reactions (additive API change, emoji fallback) | S–M | |
| 5 | Premium: animated, seasonal, outfits, Supporter pack via RevenueCat | M | Only if 3 passes and billing is on |
| 6 | Tier overlays (aura, medal, belt) on the base mascot | M | |
| 7 | iMessage and WhatsApp | M | Native build |
| — | Dedicated "How did it feel?" step after logging | S | Only if the suggestion hit rate is under 50% |

**Pass bar for phase 3 (set now, don't move it later):**

| Measure | Pass | Why |
|---|---|---|
| Mascot kept (with pre-selection) | ≥ 60% of shares | With a default, below 60% means people actively remove it |
| Suggestion hit rate | ≥ 50% kept as suggested | Otherwise improve the suggestion, or build the "how did it feel" step |
| **Shares per logged session** | **+10% vs the 4 weeks before** | The real question: does the mascot create *new* shares, not just decorate shares that would have happened anyway |
| Repeat sharers | Share again within 4 weeks: more than before | Novelty vs habit |
| Minimum sample | ≥ 150 shares | Fewer → extend by 4 weeks; don't decide on noise |

Pass on the "shares per session" and "kept" lines → phase 5 is allowed. Otherwise stop paid work and keep only what's free.
New users arriving *because of* a share can't be measured: a story image has no link. Treat that as unmeasurable. Don't count a gut feeling as a result.

**Art brief, sport balance:** the existing art covers running, cycling, swimming, strength, BJJ (4×), striking, football, basketball and racket. What's missing, by trophy-room section:
- **Endurance:** walking and hiking, rowing, wheelchair racing, handcycling, para swimming
- **Strength:** conditioning and CrossFit
- **Combat:** judo, wrestling, karate (one shared "gi" pose with a different belt or detail)
- **Team:** rugby, volleyball, handball, adaptive team sports
- **Outdoor:** climbing, surfing, snow sports
- **Movement:** dance, yoga and mobility

One base mascot per sport, with a shared pose where possible and the sport's equipment as the difference. Adaptive sports need their own art; don't skip them. Keep the 3 extra BJJ ones for variants (belts) so the launch doesn't look like a BJJ app.

## 9b. Parked for later (decided 2026-12-11)

Left out of phase 2 on purpose; revisit when the sticker book has had some use.
- **"Use in share" from the sticker book.** A sticker is shared on top of a session, so the button needs one: open the latest session's share sheet with that sticker pre-picked; with no session yet, say "Log a session first". Today the book only says where to find stickers (the Ascensi row in the share sheet). Small: app only.
- **Show rarity.** It is already in the catalogue (`rarity`: first session, Starter, Regular, Devotee, Lifer). Show it in the sticker's large view, e.g. "Starter · 10 days". Worth more once there is more variant art; today 9 of 12 stickers are first-session ones. Small: app only, plus pt-PT.

## 10. Review changes (2026-12-11)

**Round 1:** session vibes free; cycle moods separate; fixed positions; paid only after the share check; physical early, no shop; sport balance; free, earned and premium tiers; collection before shop. Postponed: redrawn rank mascots (now overlays) and outfits.

**Round 2, accepted:** one set of art in the app (clean), branding from the existing summit mark; suggestion pre-selected; pass bar set in advance with numbers; silent backfill and only one banner; 384px instead of 512px; premium = expression, not achievement; several trophies can grant one sticker and recalculation deletes nothing; rarity as metadata; catalogue from phase 1; three named layouts.

**Round 2, changed:**
- *"How did it feel" in phase 1 or 2:* no. The mascot pick is that input; a separate step only if the suggestions miss (data decides).
- *First trophy within 1–5 sessions:* the ladder starts at 10 days, so the base sticker has its own rule, not a trophy: **5 days** (raised from the first session on 2026-12-13).
- *Rarity in 5 levels (Common to Legendary):* no. Use the existing tiers, without loot-box words.
- *Sticker book only after the check:* the book can ship while the check runs. The check only blocks paid work.
- *Sport stickers in phase 1:* no. Only vibes, so nothing free is locked later.
- *Measuring new users from shares:* not possible without a link; noted as unmeasurable.
- *OTA size 1.5–3 MB:* most likely an overestimate (~0.5 MB for 14 at 384px), but the change to 384px stands.

## Sources

- Strava sticker help: https://support.strava.com/en-us/articles/17718841
- Strava Sticker Stats (BikeRadar): https://www.bikeradar.com/news/strava-sticker-stats-spring-2025-updates
- Overlay apps: Relay https://apps.apple.com/app/id6757134868, StatShot https://apps.apple.com/app/id6745430902
- Finch: https://screensdesign.com/showcase/finch-self-care-pet
- Duolingo sticker packs: https://store.duolingo.com/products/zari-sticker-pack
- Duolingo DUOMART: https://www.globalbrandsmagazine.com/duolingos-duomart-hits-tokyo/
- AI selfie stickers: https://apps.apple.com/us/app/ai-stickers-packs-from-selfie/id6755528208
