# App Review Information — draft (2026-12-16)

App Store Connect app `6836377642`. The repo builds `com.ascensis.reality` (watch: `com.ascensis.reality.watchkitapp`).
Not yet compared with what is in App Store Connect.

## Fields

| Field | Value |
|---|---|
| Sign-in required | Yes |
| User name | `<demo account email>` |
| Password | type it yourself in App Store Connect |
| First name | André |
| Last name | Silva |
| Phone number | `<+351 …>` |
| Email | andressilva03@gmail.com |
| Attachment | a short iPhone + Watch screen recording (see below) |

## Notes (paste as is, after checking the [brackets])

```text
Ascensis is a real-life progression RPG: the training you actually do (gym, running, cycling, swimming, martial arts and more) earns XP, levels, a rank and attributes for your character. All scores are calculated on our server.

SIGN IN
Use the demo account above (email and password; no third-party sign-in). It is already verified and set up, with sample training history.

WHERE TO FIND THINGS
- Home: rank, level, weekly training, recent sessions.
- + button: log a finished session, or "Start live" to record one now.
- Quests, Social (friends, feed, challenges, guilds) and Character tabs.
- Settings: gear icon at the top of Home.

PRICE
The app is a paid download; all athlete features are included. There are no in-app purchases or subscriptions in this version. Creator codes at sign-up only add a profile badge; they unlock nothing and change no price.

APPLE HEALTH
Optional. Settings > Health data. The app reads workouts, workout routes, steps, sleep, water, heart rate, distance and active energy so training counts without manual entry. The only data written to Health is workouts recorded with our Apple Watch app. Health data is not used for advertising.

BACKGROUND LOCATION
Used only while you record an outdoor session on the phone (running, walking, cycling, wheelchair racing, handcycling), to measure route, distance and pace with the screen locked. To test: + > Start live > Running, start, allow location, lock the phone and walk. The iOS location indicator stays visible. Tracking stops when the session ends.

APPLE WATCH
The watch app records workouts with heart rate, distance and route, and mirrors them live to the iPhone app. Requires watchOS 10. [KEEP IF ATTACHED: A screen recording is attached.]

ACCOUNT DELETION
Settings > Delete account > enter your password. It permanently deletes the account, character and all activities. Please test it last, or with a new account, so the demo account stays usable.

USER-GENERATED CONTENT
Users can share sessions, captions and photos, and run guilds and clubs. To report or block someone, open their profile and use the menu at the top right. Every post and photo from another user has a "..." menu to report it or block its author. Blocked users are listed under Settings > Privacy. Staff review reports within 24 hours and remove content that breaks our Terms, which prohibit abusive and objectionable content. Users can also limit what friends see, and opt out of leaderboards and search.
To try it, search Social for the second test user: [NAME].

Support: https://ascensis-api.svidadev.com/api/v1/support
Terms: https://ascensis-api.svidadev.com/api/v1/terms
Privacy: https://ascensis-api.svidadev.com/api/v1/privacy
```

## Demo account (nothing created yet)

Writes to production, so only with André's yes. Two accounts: the reviewer's and a friend with a few posts and a photo (so report/block can be tried).

1. Register both in the app with mailboxes you can read, and click the verification link (unverified accounts are blocked).
2. Finish onboarding, make the two friends, share a session with a photo from the second.
3. Fill history (BJJ, eight weeks; refuses to run twice). Type the password in your own terminal:
   `API_URL=https://ascensis-api.svidadev.com DEMO_EMAIL=… DEMO_PASSWORD=… pnpm --filter @ascensis/api exec tsx scripts/seed-bjj-demo.ts`
4. Add a run, a ride and some gym sessions so it does not look BJJ-only.
5. No comp access: the reviewer should not see coach or organiser tools that cannot be bought.

## Video (recommended)

One take: start a run on the iPhone, lock it, come back; record a workout on the Watch and show it on the phone.

## Rejection risks

1. **Plans hidden in the app (committed 2026-12-16, not pushed).** Needs to be in the submitted build, and production must have `BILLING_ENFORCED=false` (not checked). Do not attach in-app purchases to this version. The plans reappear when the server flag turns on, so turn it on only together with a version that submits the products for review. The public Terms page still says plans "may require" a subscription.
2. **No content filter found (medium-high).** Guideline 1.2 asks for a filter, reporting, blocking, timely action and contact info. No text or image filtering found in the API.
3. **Guild and club content (medium).** No report button on guild or club screens (names, bios, organiser posts, photos); only people, sessions and photos of sessions can be reported.
4. **Generic permission texts (medium).** The local Info.plist (Nov 29, may be stale) has default "Allow Ascensis to…" strings for Face ID, motion, always-location and precise location (5.1.1). Check the plist of the build you submit.
5. **Bundle ID.** Confirm the App Store Connect record `6836377642` is `com.ascensis.reality`, which is what the repo builds.
6. **iOS upload.** The Dec 8 release log shows the iOS submission failed to schedule.
7. **Paid app.** The Paid Apps agreement, tax and banking must be active for a paid download.
8. **Listing.** Do not mention Coach or Organisations subscriptions in the description or screenshots; set the privacy URL.
