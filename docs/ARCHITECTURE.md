# Architecture

## 1. Repository audit (starting point)

The brief asked for the existing project to be inspected before anything was written. This is what was there on 2026-11-10.

| Location | Finding |
| --- | --- |
| `~/Documents/repos/ASCENSIS` | An empty git repository (no commits) with a GitHub remote. Nothing to preserve. |
| `~/FitnessApp` | Only `apps/api/dist/` — compiled JavaScript output of an earlier, different product (a coach/student SaaS: students, meal plans, workout plans, MB WAY payments, S3 storage). No source files, no `package.json`, no mobile app, no database schema. |

Conclusions:

- There was no React Native / Expo project, navigation, state management, design system, asset library or build configuration to keep.
- There was no reusable backend. The compiled leftovers model coaches and paying students, not a single-athlete progression game, and without sources they could not be extended anyway. They were left untouched.
- What *was* worth carrying over were conventions visible in that output: NestJS modules with thin controllers, Prisma over PostgreSQL, Zod-validated environment and request bodies, rotating hashed refresh tokens, a global JWT guard with an opt-out decorator, and port 3333 for the API. Ascensis follows all of them.

Ascensis was therefore built new, in the `ASCENSIS` repository.

## 2. Decisions

| Decision | Why |
| --- | --- |
| **pnpm monorepo with a separate engine package** | The brief requires game rules to be independent of UI and controllers, deterministic, testable and versioned. A package with no dependencies enforces that structurally: it cannot import Prisma, Nest or React. The API runs it; the app imports its catalogues and types. |
| **NestJS 12 + Prisma 7 + PostgreSQL** | Same family as the previous project. Relational integrity matters here (ledgers, uniqueness of rewards, cascades), and PostgreSQL gives transactional recalculation plus advisory locks. |
| **Server-authoritative progression, recomputed rather than incremented** | Every write ends in one pipeline that reloads the athlete's source records and replaces the derived state. Edits and deletions are then correct by construction, and there is no endpoint through which a client could set XP, level, rank or power. |
| **Evidence model instead of "stats that go up"** | Attributes are estimated from scored measurements with a source, a date and a validation status. That is what allows current/peak/mastery to be separate, confidence to be separate from score, and incompatible measurements never to be merged. |
| **Expo SDK 58, Expo Router, TanStack Query, Zustand, Reanimated** | Current stable Expo; file-based routing with protected route groups; server state in a query cache, the small amount of client state (session, celebration queue, offline outbox) in stores. No UI kit: the design system is ~600 lines of primitives. |
| **Vector art shipped, painted art slotted** | The app must look finished without assets that do not exist yet. An original layered vector portrait and crests ship in the bundle; the art manifest swaps in painted illustrations per slot as they are delivered. See [ART_PIPELINE.md](ART_PIPELINE.md). |
| **English UI copy** | The specification and product name are English. Strings are plain literals today; see STATUS for localisation. |

## 3. System overview

```
┌──────────────────────────┐        HTTPS / JSON         ┌─────────────────────────────────────┐
│ apps/mobile (Expo)       │  ─────────────────────────▶ │ apps/api (NestJS)                   │
│                          │   Bearer access token        │                                     │
│  screens (Expo Router)   │                              │  controllers  → Zod validation      │
│  TanStack Query cache    │ ◀───────────────────────── │  services     → authorization        │
│  stores: session,        │   events for celebrations    │  ProgressionService (pipeline)      │
│   celebrations, outbox   │                              │        │                            │
│  services/health  ───────┼── HealthKit / Health Connect │        ▼                            │
│  @ascensis/engine        │   (read-only, on device)     │  @ascensis/engine  (pure rules)     │
│   (catalogues + types)   │                              │        │                            │
└──────────────────────────┘                              │        ▼                            │
                                                          │  Prisma → PostgreSQL                │
                                                          │  Expo push service (optional)       │
                                                          └─────────────────────────────────────┘
```

### 3.1 The engine (`packages/engine`)

No imports from outside the package. Organised by concern:

| Folder | Contents |
| --- | --- |
| `config/` | Catalogues and coefficients: attributes, disciplines, activity types, exercises, assessment benchmark tables, confidence, XP, power, ranks, races, classes, appearance. Adding a discipline or attribute is a change here only. |
| `activities/` | `validateActivity`, `findDuplicate`, `deriveFromActivity` (evidence and record candidates extracted from a logged activity). |
| `assessments/` | `scoreAssessment` — raw measurement → 0–100 score, with reference-group tables, bodyweight normalisation, bounds, self-report caps. |
| `attributes/` | Indicator and attribute estimation (current, peak, confidence, freshness), historical mastery, rediscovery. |
| `lifestyle/` | The four lifestyle attributes, computed from habit logs. |
| `power/`, `xp/`, `ranks/`, `potential/`, `evolution/`, `reassessment/`, `quests/`, `fairness/` | One module per system. |
| `content/` | Seed content: quests, achievements, heroes, realms, lore. |
| `progression.ts` | `computeProgression(input)` — the single orchestrating function. |

`ENGINE_VERSION`, `POWER_FORMULA_VERSION` and `XP_RULES_VERSION` are stored with every calculation run, power snapshot and XP entry.

### 3.2 The API (`apps/api`)

| Module | Responsibility |
| --- | --- |
| `auth` | Registration, sign-in, refresh rotation with reuse detection, sign-out, password change. |
| `users` | Profile, onboarding, disciplines, data export, account deletion. |
| `characters` | Creation, appearance, titles, class selection, evolution, history. |
| `activities` | Create / edit / delete / list, with validation, duplicate detection, derived evidence and records. |
| `assessments` | Recording tests and milestones (belts, competitions); staff verification and review of flagged data. |
| `progression` | The recalculation pipeline and all read endpoints (overview, attribute detail, power, history, events, XP ledger, records). |
| `quests` | Quest board, claiming, achievements. |
| `social` | Friends, guilds, rivalries, challenges, leaderboards, realms, heroes, player cards. |
| `content` | Codex (lore) and staff content management for quests, lore, heroes and realms. |
| `notifications` | In-app inbox, preferences, push tokens, delivery through Expo push. |
| `integrations` | Health platform sync endpoint and connection management. |
| `catalog` | Publishes the running rule set (`GET /catalog`). |

### 3.3 The recalculation pipeline

Every write that can affect a character goes through `ProgressionService.mutate()`, which runs the write and the recalculation **in one database transaction**, under a per-athlete advisory lock:

1. Load profile, non-deleted activities (accepted + flagged), evidence, milestones, power history.
2. Auto-enrol disciplines the athlete has actually practised.
3. Rebuild the XP ledger entries of the affected calendar days from the activities that exist now (replace, not patch).
4. Recompute personal-record flags and record XP for the affected keys.
5. Assign and re-evaluate quests; re-evaluate challenges; update guild contribution and collective quests; settle rivalries whose window has closed.
6. Run `computeProgression`. If achievements unlock and add XP, run it again (at most three passes).
7. Persist only what changed: attribute states, attribute snapshots, specialization ratings, a power snapshot, the character cache, a `CalculationRun` with a structured diff.
8. Emit progression events (level-up, rank-up, class unlocked, evolution available…) and notifications. Pushes are sent only after commit.

If any step fails the whole transaction rolls back, so a stored activity can never exist without its effects.

Because step 3–6 are recomputation, deleting an activity removes its XP, the evidence it produced, any record it set, the quest progress it gave and — if a quest or challenge reward depended on it — revokes that reward with an audit event.

## 4. Data model

PostgreSQL, 40 tables, one migration. Full definitions with comments: [`apps/api/prisma/schema.prisma`](../apps/api/prisma/schema.prisma).

**Sources of truth**

- `Activity` (+ `ActivitySet`) — what the athlete did. Soft-deleted so past calculations stay explainable. Unique on `(userId, source, externalId)`, which makes health imports idempotent.
- `Assessment` — scored evidence. Either explicit (a test), derived from an activity (`activityId`), or representing a milestone (`milestoneId`). Stores raw value, unit, normalised value, score, source, status, the bodyweight used and the engine version.
- `Milestone` — belts, competition results, certifications, with verification status.
- `XpEntry` — the XP ledger. Total XP is always `SUM(amount)`. Unique on `(userId, sourceType, sourceId)`: a reward cannot be paid twice.

**Derived caches** (rebuilt by the pipeline): `AttributeState`, `SpecializationRating`, cached fields on `Character` including the full last `ProgressionResult`.

**History and audit**: `CalculationRun` (trigger, engine version, diff), `AttributeSnapshot`, `PowerSnapshot` (with the full term-by-term breakdown), `ProgressionEvent`, `RankHistory` (revoked, never deleted), `EvolutionHistory`, `ClassHistory`, `RecordEntry`.

**Game content** (editable without a release): `QuestDefinition`, `AchievementDefinition`, `Universe`, `Hero`, `LoreEntry`.

**Social**: `Guild`, `GuildMember`, `Friendship`, `Rivalry`, `Challenge`, `ChallengeParticipant`, `CollectiveContribution`.

**Other**: `Profile`, `UserDiscipline`, `UserQuest`, `UserAchievement`, `Notification`, `NotificationPreference`, `PushToken`, `HealthConnection`, `SyncBatch`, `ReassessmentRequest`, `RefreshToken`.

Indexes follow the hot queries: activities by `(userId, localDate)` and `(userId, startedAt)`, evidence by `(userId, typeKey, measuredAt)`, leaderboards by `(bracketKey, overallPower)` and `(disciplineKey, power)`.

## 5. Security and privacy

- **Passwords**: Argon2id (19 MiB, t = 2). Sign-in takes the same time for unknown emails and returns the same message.
- **Sessions**: 15-minute access tokens; refresh tokens are single-use, stored only as SHA-256 hashes, and grouped into families. Presenting an already-rotated token revokes the whole family. Changing the password ends every session.
- **Authorization**: every query is scoped to the caller's user id. Another athlete's private resource returns 404, not 403. Staff routes require the `ADMIN` role, which can only be granted in the database.
- **Input**: every body, query and path parameter is parsed with Zod; unknown keys are dropped, so extra fields such as `level` or `role` are simply ignored.
- **Transport**: Helmet headers, CORS allow-list (a wildcard is refused in production), global rate limit plus a much tighter one on credential endpoints.
- **Health data**: never shown to other athletes — player cards carry game identity only. A power rating is hidden from others while it is provisional. `GET /me/export` returns everything held about the athlete; `DELETE /me` (password required) removes it all through cascades.
- **Mobile**: tokens are kept in the platform keychain/keystore (`expo-secure-store`). Health platforms are accessed read-only.

## 6. Mobile application

- **Navigation**: three protected route groups decided by session state — `(auth)`, `(setup)` (onboarding and character creation) and `(app)`. Inside the app, four tabs (Home, Quests, Realm, Character) and a centre button that opens activity logging from anywhere in one tap.
- **Data**: one typed hook per endpoint. Any successful mutation invalidates the cache (one write can move XP, quests, power and leaderboards) and feeds returned progression events to the celebration queue.
- **States**: every query renders through one wrapper — loading, error with retry (never swallowed), empty, content.
- **Offline**: if logging fails because the device is offline, the activity is written to an on-device outbox and sent when the app is next active. The server stays the authority: nothing is credited until it accepts the entry, and its duplicate detection makes retries safe.
- **Animation**: Reanimated for progress bars and entrances; a single full-screen celebration reserved for level-ups, rank advancements, evolutions, achievements, class unlocks and records.
- **Health**: `services/health/provider.{ios,android}.ts` implement one interface against the real native modules and report honestly when the module is not part of the running build.

## 7. What is deliberately not here

No job scheduler: time-based work (assigning the day's quests, expiring old ones, settling rivalries) happens lazily on the athlete's next read or write. No websocket layer: screens refetch on focus and after writes. Both are reasonable next steps at scale and are listed in STATUS.
