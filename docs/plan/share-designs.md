# Share designs: audit and plan

2026-12-04. Reality edition. Reference: the share screen of Strava on Android for a 5 km run (five screenshots, 20 designs). **Phases 0 to 4 are built** (see [../STATUS.md](../STATUS.md)); the audit below describes the app before them. Not yet checked on a phone. Decisions taken: heart rate behind a switch, off by default; calories added. Dropped for now: the replay video (phase 5), the 3D flyover and a public activity link with "Copy link".

## Summary

- Strava offers 20 designs for a run: 16 transparent stickers, 2 map images and 2 videos.
- Ascensis has 5 outputs: a story card, a post card and three stickers (Bold, Stats, Splits). Two of them roughly cover a Strava design: Splits, and Stats (big stats over a small route).
- 15 of the 16 transparent stickers can be built from data Ascensis already has (two of those roughly exist). Only the town sticker needs something new. The 6-stat designs will lack calories until Ascensis stores them.
- Map images can use the maps already in the app. Videos need new native code.
- Every Ascensis design carries the new summit path mark. The story card and the Stats and Splits stickers were checked on web with it; Bold uses the same component.

## 1. What exists today

| Piece | Where | Notes |
| --- | --- | --- |
| Story (9:16) and post (4:5) cards | `components/game/ShareCard.tsx` | Photo or generated poster; route drawn as a line, ends trimmed |
| Stickers: Bold, Stats, Splits | same file | Transparent PNG, copied to the clipboard or sent to the share sheet |
| Capture and share | `services/shareImage.ts` | `react-native-view-shot`, `expo-clipboard`, `expo-sharing`; nothing on web |
| Entry points | activity screen, session recap, profile photos, assessments | |
| Route line | `RouteOutline` in `components/game/RouteMap.tsx` | SVG, no map tiles |
| Maps | `react-native-maps` | In the builds; Android build 32's manifest has a Maps key entry |

### Gaps found

1. **Three stats at most.** `publicStats` cuts the list to three, so elevation never appears on a run.
2. **Heart rate and effort are never shared**, by design. Strava shows average heart rate.
3. **Calories are not stored at all.** Neither health provider reads them; Android has only the write permission.
4. **No place name.** Start time is available (`startedAt` plus the offset); the town is not.
5. **Splits cover full kilometres only.** Strava also shows the last part kilometre.
6. **The sticker picker is cut off on web:** with three styles the row is wider than the screen, the first and third are clipped and it does not scroll. Not checked on a phone.
7. **Photo shares are poorer:** a card made from a profile photo has no route and no splits.
8. **No public activity page**, so there is nothing for a "Copy link" button to point at beyond the invite link.
9. **Distance format differs:** the English card shows "2.77 km" and "Lv 1". Check pt-PT on every new design.

## 2. The 20 designs

Size: S under half a day, M about a day, L several days. "JS" ships without new native code.

| ID | Design | In Ascensis | Needs | Size | Phase |
| --- | --- | --- | --- | --- | --- |
| A1 | Route over a row of distance, pace, time | partly (Stats) | JS | S | 1 |
| A2 | Route and logo only | no | JS | S | 1 |
| B3 | One row: distance, pace, time | no | JS | S | 1 |
| B4 | Grid of 6 stats | no | all stats; calories and HR optional | S | 1 |
| C1 | Six stats stacked, centred | no | all stats | S | 1 |
| C2 | Outline capsules with logo, date, sport | no | JS | M | 1 |
| C3 | Splits bars | **yes** | add the part kilometre | S | 1 |
| C4 | Large stacked stats over a small route | **yes** (Stats) | enlarge | S | 1 |
| D1 | Stats rotated along the right edge | no | JS; check rotated text in the Android capture | M | 1 |
| D2 | Large route over a dotted table | no | JS | M | 1 |
| D3 | Dotted table only | no | JS | S | 1 |
| D4 | Large route behind the stacked stats | no | JS | S | 1 |
| E1 | Start time in a capsule | no | JS | S | 1 |
| E2 | Town and district with sport icon | no | reverse geocoding | M | 2 |
| E3 | Receipt ticket: weekday and date | no | JS | S | 1 |
| E4 | Route with rotated edge stats | no | D1 plus route | S | 1 |
| B1 | Full map image with title and stats | no | map snapshot | M | 3 |
| B2 | Branded card: map inset, title, link sticker slot | no | map snapshot; a link | M | 3 |
| A3 | Flyover, 3D video | no | 3D terrain and video encoding | L | not recommended |
| A4 | Activity replay video | no | video encoding (native) | L | 5 |

Ascensis keeps what Strava lacks: the poster card, the Bold sticker, BJJ roll tape and medals, XP, rank and records.

## 3. Design rules

- **Brand:** one `BrandMark` lockup (summit path mark plus ASCENSIS, white) used by every template; mark alone where space is tight. No template draws its own logo.
- **Our look, not a copy:** keep the layouts, use Ascensis fonts and the gold accent for routes and bars (belt colour for BJJ). Do not reuse Strava's name, shoe icon or orange.
- **Privacy:** routes stay end-trimmed on every design. The place sticker names the town only. Start time and place appear only when the athlete picks that design.
- **Availability:** a design shows only when the session has its data (no route, no route designs). Strength, WOD and others get the table, grid, capsule and receipt designs with sets, volume and rounds.
- **Language:** every label in English and pt-PT, with units from the athlete's settings.

## 4. Phases

### Phase 0: foundations (JS)

- Split `ShareCard.tsx` into `components/share/`: `data.ts`, `BrandMark.tsx`, `templates/`, `registry.ts`. Each registry entry has an id, a name, `available(data)`, transparent or card, and a render function.
- `ShareCardData` keeps all public stats; each template picks how many.
- Replace the sideways sticker row with a two-column grid like the reference (fixes gap 6). Preview only what is on screen.
- Record the design id on `activity_shared`.

### Phase 1: the transparent stickers (JS)

A1, A2, B3, B4, C1, C2, C3, C4, D1, D2, D3, D4, E1, E3, E4. No API change.

If heart rate is approved (decision 1): a switch "Include heart rate", off by default, remembered on the device, and the sheet's note ("Heart rate and effort are never on the image") changes in both languages.

### Phase 2: place and calories

- **E2:** reverse geocode on the device (`expo-location`) from the middle of the trimmed route; hide the design when it fails. Check on Android whether this needs location permission at share time.
- **Calories** (only if decision 2): add `metrics.caloriesKcal` to the engine and API (additive; deploy the API first), read it on iOS from the workout's active energy, and on Android from Health Connect. Android needs a new read permission: new store build and an updated Health Connect declaration in Play Console.

### Phase 3: map images

B1 and B2 with the map's own `takeSnapshot`, then composed with the stats as a normal card. Keep the Apple or Google attribution on the image. Where there is no native map, hide the two designs. Needs checking on both platforms; a map view cannot be assumed to capture with `view-shot`.

### Phase 4: actions under the grid

Copy (exists), Save and More (share sheet). A direct "Save to photos" on Android needs `expo-media-library` (native). "Copy link" needs a public, privacy-aware activity page in the API; until then B2's link slot takes the invite link.

### Phase 5: replay video

A4: draw the route progressively over the map or the poster, and encode it with a small native module (AVAssetWriter, MediaCodec) or on the server. Prototype the encoder before promising it. A3 (3D flyover) needs paid 3D map imagery and is not worth it now.

## 5. Release

The logo change altered native files, so the next store build gets a new fingerprint. Phases 0 to 2 (without calories) are JavaScript only: they can ship inside that build, or as an update to it afterwards. They will not reach builds iOS 30 or Android 32 as an update if published from code that includes the logo change.

## 6. Verification

- Unit tests for the data builders and `available()` of every design.
- Web: a temporary local switch for `canShareImages` shows the sheet and every design (not to be committed).
- Devices, one iPhone and one Android: transparency of the copied PNG, paste into an Instagram story, rotated text, map snapshots.

## Decisions for you

| # | Decision | Recommendation |
| --- | --- | --- |
| 1 | Allow average heart rate on shared images? | Yes, behind a switch that is off by default |
| 2 | Add calories (new data, new Android health permission)? | Later; ship the grid with distance, pace, time, climb first |
| 3 | Lock some designs, as Strava does? | No: all free, every share advertises Ascensis |
| 4 | Videos? | Replay after the images; no 3D flyover |
