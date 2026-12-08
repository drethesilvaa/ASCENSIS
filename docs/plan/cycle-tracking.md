# Cycle tracking: period and PMS support

Status: **phases 1–6 built** (2026-12-08; phase 6 behind `CYCLE_GAP_NOTE_ENABLED`, off by default, copy awaiting sign-off). Phase 7 is backlog. See STATUS.md.

Origin: female athletes asked for a feature around their period and PMS. This plan tells the executing agent **what, where, in what order and how to verify**. Follow it end to end; for open decisions (section 9) use the stated default and record it.

---

## 1. Why, and what the evidence allows

- **Performance barely changes across the cycle.** McNulty et al. 2020 (Sports Medicine, 78 studies): a trivial, uncertain dip in the early follicular phase (pooled ES ≈ −0.06), low-quality evidence. The authors advise **against general phase-based guidance** and for an individual approach. https://pmc.ncbi.nlm.nih.gov/articles/PMC7497427/
- **"Cycle syncing" is marketing.** Almost no direct trials. Even Oura says there is no proven best workout per phase.
- **Exercise helps PMS.** Meta-analysis of RCTs: global PMS score SMD −1.08 (95% CI −1.88 to −0.29), trials mostly high risk of bias. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7465566/ · 2026 review: improved negative affect, pain, fatigue. https://pubmed.ncbi.nlm.nih.gov/41507956/
- **Changes in the cycle are worth a doctor's look.** Months without a period have many causes (pregnancy, contraception changes, stress, medical conditions, low energy availability from training and under-eating). The app cannot tell them apart and never diagnoses.
- **Privacy is the real risk.** FTC v. Flo (2021): shared health data with analytics despite promising privacy. In the EU this is GDPR Art. 9 special-category data: explicit consent, minimal collection, easy deletion and withdrawal.

Competitors: WHOOP (phase coaching from temperature/HRV), Oura (cycle tied to readiness), Garmin (logging; adaptive plans via Wild.AI), Apple Health (storage hub).

## 2. Principles (permanent)

1. **Ascensis measures progression, not compliance.** Health and wellbeing always come before a streak, a quest or Power.
2. Ascensis never tells anyone how to train by phase. It (a) never punishes the days the cycle makes hard, (b) offers gentle optional movement on symptom days, (c) shows each athlete *their own* pattern, (d) raises one private, non-diagnostic signal.
3. No score, XP, Power, rank, achievement or quest reward depends on cycle data.
4. **Cycle tracking is not a progression system.** No cycle XP, levels, streaks, badges or rewards for logging. Logging must never feel like an obligation.
5. Cycle data is visible to its owner only. Not coaches, guilds, friends, leaderboards, staff tools, analytics, logs or crash reports.

## 2b. Positioning

Never market this as "train by your cycle" or "optimise your hormones". The message: progression isn't linear; rest and hard days don't make progress worth less.

## 3. Scope

In: opt-in cycle log, symptom log, next-period estimate with confidence, rest protection, gentle PMS quests, personal insight, cycle-gap wellbeing note, consent/withdrawal, export/delete, en + pt-PT.

Out (do not build): phase-based training plans, XP/Power modifiers by phase, ovulation/fertility prediction or anything contraception-related (medical-device territory), wearable-based phase detection, sharing of any kind, analytics events containing cycle data.

## 4. Conventions

Same as the rest of the repo (see `CLAUDE.md`, `docs/plan/coaching-bonus.md` §0):
- Engine logic is pure and tested in `packages/engine`; run `pnpm engine:build` after changes.
- API changes and migrations **additive only** (old app builds stay in use). Migration name `<timestamp>_cycle_tracking`.
- Every new per-user table: cascade on delete, included in `@Get('export')` in `apps/api/src/modules/users/users.controller.ts`, reviewed in `delete-account.ts`.
- String columns holding enum-like values (`flow`, `symptoms`, `context`) are validated strictly with zod on every write. Plain strings, not Postgres enums, so later additions stay additive.
- Strings: English key, pt-PT ("tu") in `packages/engine/src/i18n/pt.ts` or `apps/mobile/src/locales/`.
- UI: tokens from `apps/mobile/src/theme/index.ts` and components from `components/ui`.
- Do not edit `apps/mobile/.env`.

### Dates

- Every cycle date is a calendar day `YYYY-MM-DD` in the athlete's timezone, never a timestamp. The API accepts and returns strings; the engine works on strings.
- "Today" on the server is resolved with the existing profile `timezone` field (`Profile.timezone`, default `UTC`), the same way existing daily records do (`schema.prisma`: "Calendar day in the athlete's timezone"). A log at 23:30 in Lisbon belongs to that Lisbon day.

## 5. Data model (phase 1)

Postgres, so `String[]` is supported.

```prisma
model CycleSettings {
  userId          String    @id
  enabled         Boolean   @default(false)
  /// Explicit Art. 9 consent. Kept when the feature is turned off with data kept;
  /// cleared only by the full wipe.
  consentAt       DateTime?
  /// Version of the consent text the user accepted (e.g. "2026-12-v1").
  consentVersion  String?
  /// Turns off prediction and the cycle-gap note.
  context         String    @default("none") // none | hormonal_contraception | pregnancy | perimenopause | other
  remindersOn     Boolean   @default(false)
  /// Last time the cycle-gap note was dismissed (cooldown).
  gapDismissedAt  DateTime?
  updatedAt       DateTime  @updatedAt
  user            User      @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model CycleDay {
  id        String   @id @default(cuid())
  userId    String
  date      DateTime @db.Date
  flow      String?  // none | spotting | light | medium | heavy
  symptoms  String[] // cramps | fatigue | low_mood | irritability | bloating | headache | breast_tenderness | poor_sleep
  note      String?  @db.VarChar(280)
  createdAt DateTime @default(now())
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([userId, date]) // also serves as the lookup index
}
```

Periods are derived, not stored. Nothing about the cycle goes on `User` or `Profile`, so no other query can leak it by accident.

## 6. Phases

Order: 1 → 2 → 3 → 4 → 5. Phase 6 needs André's go-ahead after review. Phase 7 is backlog. One commit per phase.

### Phase 1: engine + API

Engine, `packages/engine/src/cycle/`, all with unit tests (empty, single entry, irregular, missed log, timezone-free string dates):

- `periods(days)` → period intervals. A period day is `flow ∈ {light, medium, heavy}`; merge gaps ≤ 2 days. **Comment in code:** spotting alone does not start a period, on purpose; do not "fix".
- `isSymptomDay(day)` → flow ≥ light, or ≥ 1 symptom. Spotting alone is not a symptom day (same comment).
- `estimateNext(periods)` → `{ date, windowStart, windowEnd, confidence: 'none' | 'preliminary' | 'established' | 'irregular', basedOn: number, lastError: number | null }` (dates are `YYYY-MM-DD`, null when `none`). The app renders exactly this window and does no date math of its own:
  - Use the last ≤ 6 cycle lengths. Lengths > 45 days are treated as **probable missed logs** and dropped; lengths < 21 are dropped too.
  - < 2 valid lengths → `none` (no date).
  - Median of valid lengths. 2–3 valid → `preliminary`; 4–6 → `established`.
  - If the valid lengths span more than 9 days (max − min), → `irregular`.
  - Window: `preliminary` and `established` → `date ± 3` days. `irregular` → from last start + shortest valid length to last start + longest valid length.
  - Always shown as an estimate. Also return `lastError` (days between the previous estimate and the actual start) so accuracy can be shown later; not displayed in v1.

API module `cycle`, own user only, no admin, coach or staff route. Ownership is checked on every route regardless of state.

Timezone tests (engine and e2e): a log at 23:30 and 00:30 local; changing the profile timezone (Lisbon → Tokyo) must not move any stored date; editing a past period start and deleting a period both recompute the estimate and protected days.

| Endpoint | When disabled |
| --- | --- |
| `GET /cycle/settings` | allowed |
| `PUT /cycle/settings` | allowed (turning on requires `consent: true` + `consentVersion`) |
| `GET /cycle/days?from&to` | 403 |
| `PUT /cycle/days/:date` | 403 |
| `DELETE /cycle/days/:date` | 403 |
| `POST /cycle/gap-dismiss` | 403 (sets `gapDismissedAt = now`) |
| `GET /cycle/summary` | 403 |
| `DELETE /cycle` (full wipe) | allowed |

- `PUT /cycle/days/:date` with no flow (or `none`), no symptoms and an empty note **deletes the row** (no empty shells). `:date` must be `YYYY-MM-DD` on every route. On `PUT` only, it must also be not in the future and not earlier than 2 years back; `DELETE` accepts any past date so old entries can always be removed.
- Turning off: `PUT /cycle/settings { enabled: false, keepData: boolean }`. `keepData: false` runs the same wipe as `DELETE /cycle`. `keepData: true` keeps rows and consent and stops all use (rest protection, quests, signals ignore the data while disabled).
- `DELETE /cycle` deletes all `CycleDay` rows and resets settings, including `consentAt`/`consentVersion`.
- `GET /cycle/summary` → current period, `estimateNext` result, last 6 cycle lengths, the cycle-gap note if active (see phase 6; **not** in `/wellbeing`).

Leak prevention:
- Exclude `/cycle` bodies and responses from request logging and Sentry breadcrumbs (check the logging interceptor and Sentry `beforeSend`).
- Make sure Prisma errors on `CycleDay` don't print bound parameters (`note`, `symptoms`) to logs or Sentry: map errors in the cycle service to generic messages and check the Prisma client `log`/`errorFormat` settings.

Export and delete-account updated. e2e `apps/api/test/cycle.e2e-spec.ts`: consent required, settings reachable when disabled, 403 on data routes when disabled, ownership, empty PUT deletes, turn-off with and without data, wipe, export contains rows, date validation.

### Phase 2: app (log and calendar)

- Settings → Training preferences → "Cycle tracking" toggle opening a consent screen: what is stored, that it is never shared or used for scores, how to turn it off and delete. Button "Turn on". Consent text is versioned (`consentVersion`). The current version is a constant in the API. When it changes: a change that only clarifies wording keeps users enabled and shows a one-time notice; a change in what is collected or how it is used requires re-accepting. Until they re-accept, data routes return 403 with `consent_outdated` (the data is kept), and the app shows the consent screen again. Which kind a bump is gets decided by whoever bumps it and written next to the constant. Not shown in onboarding, and not shown based on sex: anyone can turn it on.
- Turning off asks: "Turn off and keep my history" / "Turn off and delete everything". Withdrawing is as easy as turning on (two taps).
- Screen `app/cycle/index.tsx`: month calendar (period days, logged symptoms, estimate shown dashed and labelled "estimate", as a window when `irregular`, with "based on N cycles"), quick "Log today" sheet (flow chips + symptom chips + note). Symptoms can be logged with no flow (PMS days before a period, cramps without bleeding); the sheet must not require flow. Irregular estimates use neutral copy, never the word "irregular" alone: "Your cycle lengths have varied, so the estimate has a wider window." Past days can be logged (back-filling heals rest protection, see phase 3).
- Optional local reminder near the estimated date (`remindersOn`), neutral on the lock screen: "Time for your check-in", no mention of periods.
- Reminder lifecycle: **cancel** every scheduled cycle reminder when the feature is turned off, the wipe runs, `remindersOn` turns off, `context` changes away from `none`, or the user signs out. **Reschedule** whenever a period start is logged, edited or deleted and the estimate changes. Keep the scheduled notification ids so cancellation is exact. Test this on a device.
- Client storage: **never add `cycle` query keys to `PERSISTED`** in `apps/mobile/src/services/offlineCache.ts` (add a comment there saying so). Remove cycle queries from the in-memory query client on sign-out and when the feature is turned off.

### Phase 3: rest protection (engine)

- Introduce a **generic protected-days input** for the evaluators: `protectedDates: ReadonlyMap<string, ProtectedDateSource>` keyed by `YYYY-MM-DD`, with `type ProtectedDateSource = 'cycle'` now (pause, illness or recovery days can be added to the union later). The Discipline formula is unchanged; evaluators treat a protected date as an intentional rest day for Recovery Habits and for active-days/streak quests. Check how `pause/pause.ts` already freezes things and reuse that shape where it fits.
- A logged symptom day is protected only while the feature is enabled.
- **Retroactive:** progress is recomputed from data, so logging yesterday's cramps today must restore yesterday's protection. Required test case.
- Leak check: wherever streaks, rest days or Recovery Habits show to others (coach views, guilds, friends, profile), a protected day looks exactly like an ordinary rest day. No label, colour or count differs. Required test or manual check, written down in STATUS.
- Update `docs/PROGRESSION.md` and bump `packages/engine/src/version.ts`.

### Phase 4: gentle quests

- When today (athlete timezone) is a symptom day, the quest card first asks "How are you feeling today?" with three choices: **Gentle movement** (show the quest), **Rest today** (show nothing more; rest is already protected) and **No suggestions** (hide the card for the rest of the cycle). Ignoring the card is the same as "Rest today". Only after "Gentle movement", offer one optional quest from a small pool (10–20 min walk, yoga, mobility, easy swim). It appears **alongside** existing daily quests, even if the athlete already trained. If the day is logged in the evening it simply appears then; nothing expires with a penalty.
- Normal XP for the activity, no extra bonus, no failure state, no "cycle" in its title. Reuse the gentle-quest pool from `pause/pause.ts` if it fits.

### Phase 5: personal insight

Descriptive only, measures activity, not performance.

- Shown only with ≥ 3 complete logged cycles **and** ≥ 3 sessions on period days **and** ≥ 6 sessions on other days, counting days with a logged session only (rest days are not zeros).
- Copy shows the sample: "In your last 3 cycles you did 6 sessions on period days and 14 on other days. Average length: 38 min vs 45 min." Plus: "This shows how much you trained, not how well."
- No advice, no phase names beyond "period days".

### Phase 6: cycle-gap note (only after André's review of the wording; a doctor's review is recommended)

- Separate from phase 5: this is a health note, not analytics.
- Fires when: enabled, `context = none`, **at least one period was ever logged**, the last period started > 90 days ago, and the athlete is still using the app (logged anything in the last 14 days). Training volume is **not** a condition.
- Copy acknowledges logging gaps and does not diagnose: "No period logged in over 3 months. If that's because you haven't had one, not just because you stopped logging, it's worth talking to a doctor. Cycle changes can come from training, eating, stress and many other health reasons." Link to a reliable resource (`showResource`). A second line may mention that training a lot without eating enough can affect the cycle; never names RED-S as a diagnosis, never changes training.
- Dismiss calls `POST /cycle/gap-dismiss`. **Once per gap:** the note is suppressed while the dismissal's calendar day in the athlete's timezone is on or after the last period start (convert `gapDismissedAt` to `YYYY-MM-DD` first; never compare a timestamp with a calendar date). A newly logged period ends the gap; a later gap can show the note again.
- Served from `GET /cycle/summary` and shown on the cycle screen and dashboard card, **not** through `/wellbeing`, because `wellbeing` is in the offline-cache persisted set.
- Under 18 (from `Profile.birthYear` via `ageBracket()`): softer copy pointing to a parent, guardian or doctor. Unknown age → adult copy.

### Phase 7 (backlog, not now)

Apple Health / Health Connect read/write (separate permission prompt); cycle history combined with effort and recovery metrics; showing estimate accuracy.

## 7. Privacy checklist (must all pass)

- [ ] Off by default; explicit, versioned consent stored with timestamp.
- [ ] Withdrawal as easy as consent; keep-or-delete choice on turn-off.
- [ ] No cycle data in analytics, logs, Prisma errors, Sentry, push payloads, share cards, coach/staff views, guilds, leaderboards, offline cache.
- [ ] Full wipe on demand; account deletion removes everything; export includes everything.
- [ ] Privacy policy updated: GDPR Art. 6 legal basis plus Art. 9(2)(a) explicit consent, retention, backups (wiped rows age out of backups on the normal backup retention; say so). André to review the legal text.

## 8. Definition of done (per phase)

`pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm test:e2e` green; pt-PT strings present; `docs/STATUS.md` entry saying what was verified and what was not (e.g. on-device walkthrough).

## 9. Open decisions (defaults)

1. Name in the app: default **"Cycle"** / pt-PT **"Ciclo"**.
2. Paid or free: default **free** (health feature; do not gate it).
3. Data at rest: default **regular DB with existing encryption at rest**; app-level field encryption only if André asks.
4. Protected rest per cycle: default **no cap** (XP is unaffected anyway).
5. Phase 6 copy: **needs André's sign-off** before shipping; build behind a flag that defaults off.

## 10. Review log

2026-12-08: two external LLM reviews. Taken: settings/wipe reachable when disabled, keep-or-delete on turn-off, versioned consent, timezone/date rules, empty-row cleanup, missed-log-tolerant estimate with confidence, insight minimums on both groups, cycle-gap guards (requires a logged period, no training condition, cooldown, non-diagnostic copy), retroactive protection test, leak checks for protected days and Prisma errors, generic protected-days input, separate phases for insight and the health note, permanent "progression, not compliance" principle. Not taken: the `String[]`/MySQL concern (the database is Postgres) and the age-field concern (`Profile.birthYear` exists). Second round: dismissal is once per gap with its own endpoint, reminder cancel/reschedule rules, `protectedDates` as a Map with a source, the estimate window comes from the engine, 2-year limit only on writes. Third round: dismissal compared as calendar days, consent-version bump rules. Fourth round: symptoms without flow in the UI, "how are you feeling" step before the gentle quest, neutral copy for varied cycles, explicit timezone tests, positioning. Not taken: symptom logging under a separate consent without estimates (adds a second consent model for little gain; revisit if users ask), richer effort/sleep correlations (backlog, phase 7). New from checking the code: the cycle-gap note stays out of `/wellbeing` because that response is persisted offline.
