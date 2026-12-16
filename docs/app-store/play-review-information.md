# Google Play Console review information — draft (2026-12-16)

App `com.ascensis.reality`. Not compared with what is in Play Console. Written from the code; not run on an Android phone.

**Before submitting:** deploy the corrected privacy policy (the live one still denies Health Connect writes and background location).

## App content → App access
Choose "All or some functionality is restricted", add one instruction.

- **Name:** `Demo account`
- **Username:** `<demo account email>`
- **Password:** type it yourself
- **Any other information** (500 character limit):

```text
Email and password sign-in, no codes or 2FA. The account is verified and has sample data.
+ button: log a session or "Start live" (Running records GPS). Social tab: friends, feed, challenges, guilds. Report or block: a player's profile menu, or "..." on a post. Health Connect: Settings (gear on Home) > Health data. Delete account: Settings > Delete account (please test last).
No in-app purchases.
```

## Store listing contact details
Email: the address you want public (it is shown on the store). Phone: optional, also public; leave empty. Website: your site or `https://ascensis-api.svidadev.com/api/v1/support`.

## App content → other declarations

| Item | Answer |
|---|---|
| Privacy policy | `https://ascensis-api.svidadev.com/api/v1/privacy` |
| Ads | No |
| Target audience | 13 and over (Terms say 13+); not designed for children |
| Content rating | Declare user-generated content and user interaction; no violence, sex or gambling |
| Data deletion URL | `https://ascensis-api.svidadev.com/api/v1/account-deletion` |
| News / Government / Financial features | No |
| Health apps | Activity and fitness, sleep; period tracking (the cycle feature) |

### Location permissions (background location)
- **Main purpose:** `Ascensis is a fitness progression app. Users record training, including live outdoor sessions.`
- **Feature that needs background location:** `Live outdoor session recording (running, walking, cycling, wheelchair racing, handcycling). Route, distance and pace keep recording while the phone is locked or in a pocket. It starts only when the user starts a session, shows a notification while running, and stops when the session ends.`
- **Video (required, you record it on a real phone):** + > Start live > Running > the in-app explanation > Continue > allow "all the time" > lock, walk, unlock > end session.

### Foreground service (location, health)
`Location: records the route of a session the user started. Health: keeps a workout session the user started running.` Attach the same video. Check which service uses the health type on the phone; drop the permission if none does.

### Health Connect permissions (one justification each)
| Permission | Justification |
|---|---|
| Read exercise, distance, elevation gained, active calories, steps | Imports the user's training so it counts toward their character without manual entry. |
| Read exercise routes | Shows the map, distance and splits of imported sessions. |
| Read heart rate, resting heart rate, HRV | Shows session heart rate and recovery. |
| Read sleep, hydration | Counts recovery toward the character's progress. |
| Read in background | A daily sync imports new workouts without opening the app. |
| Write exercise, route, heart rate, distance, active calories | Saves workouts recorded with the Ascensis Wear OS app. |

Check each read row against what the app really shows before sending.

### Data safety
Collected: yes. Encrypted in transit: yes. Users can request deletion: yes. Shared with third parties: no (service providers do not count; confirm that holds for every one).

| Data type | Required? | Purpose |
|---|---|---|
| Name, email, user ID | Required | Account |
| Sex, birth year (other info) | Optional | App functionality |
| Health info, fitness info | Optional | App functionality |
| Precise location | Optional | App functionality |
| Photos | Optional | App functionality |
| Other user content (notes, captions) | Optional | App functionality |
| App interactions | Optional (consent) | Analytics |
| Crash logs, diagnostics | Required | Analytics / stability |
| Device ID (push token) | Optional | Notifications |

Purchase history: not collected while no in-app purchases are offered.

## Play risks
1. **Privacy policy:** corrected and committed, not live until the API is deployed. High.
2. **Health Connect and background location declarations** are reviewed by hand and often refused; submit early.
3. **UGC:** no content filter, no report button on guilds and clubs.
4. **Testing requirement:** a personal developer account created after Nov 2023 needs a closed test with 12 testers for 14 days before production.
5. **Paid app:** needs a payments profile; an app first published free can never become paid. Set the price before publishing.
6. **Elevation permission:** `app.json` declares it; the local generated manifest (may be stale) does not. It also has `SYSTEM_ALERT_WINDOW`, which the app should not need. Check the uploaded bundle.
7. **Wear OS:** mention it only if the watch build is uploaded and Wear OS is opted in (it needs its own screenshots).

The demo accounts are the same two as for Apple ([review-information.md](review-information.md)).
