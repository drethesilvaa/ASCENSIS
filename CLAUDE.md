# Ascensis

Real-life progression RPG. pnpm monorepo:

- `packages/engine`: every game rule. Pure TypeScript, no I/O, deterministic.
- `apps/api`: NestJS + Prisma + PostgreSQL. Owns all progression; clients never submit XP, level, rank, power or attribute values.
- `apps/mobile`: Expo / React Native, Expo Router.

Ascensis is Reality-only. There used to be a fantasy edition; it is dead and gone. Never mention it, bring it back, branch on it, or use it as a reference point in any new code, docs, or discussion — treat it as if it never existed.

## Commands

- `pnpm typecheck`, `pnpm lint`, `pnpm test`. For one package: `pnpm --filter @ascensis/<engine|api|mobile> test`
- `pnpm test:e2e`: API integration tests; needs `pnpm db:up`
- `pnpm engine:build`: run after engine changes; the API and app import the built engine
- `pnpm api:reality`: local API on port 3334. Use this one; ignore any other `api:*` script.

## Rules

- `apps/mobile/.env` points at the **production** API. For local testing, override `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_REALITY_API_URL` and `PUBLIC_API_URL` on the command line and start Expo with `--clear`. Don't edit `.env`.
- The API deploys before the app, and old app builds stay in use: keep API changes and migrations additive.
- User-facing text needs English and European Portuguese (pt-PT, "tu"): `packages/engine/src/i18n/pt.ts` (keyed by the English text) or `apps/mobile/src/locales/`.
- Haptics: use the helpers in `apps/mobile/src/lib/cycleHaptics.ts` (`tick` for choices, `saved`, `removed`) instead of calling `expo-haptics` directly. They skip web and swallow errors. Give feedback on meaningful actions only (choosing, saving, removing, completing, rewards), never on plain navigation or scrolling. Haptics can't be checked on web, so say so in `docs/STATUS.md` as not verified.
- When rules or coefficients in `packages/engine/src/config` change, update `docs/PROGRESSION.md` and bump the version in `packages/engine/src/version.ts`.
- After a feature, add a short dated entry at the top of `docs/STATUS.md`: what changed, what was verified, what was not.

## Docs: read only what the task needs

These files are long. Search for the relevant section instead of reading them whole.

- `docs/STATUS.md`: what is done, verified and missing (newest first)
- `docs/ARCHITECTURE.md`: system design, data model
- `docs/PROGRESSION.md`: formulas and game rules
- `docs/API.md`: endpoints
- `docs/EDITIONS.md`: where edition text lives
- `docs/BILLING.md`: subscriptions
- `docs/DEPLOYMENT.md`: production (Coolify on Hetzner; the Render setup is old)
- `apps/mobile/README.md`: app releases and over-the-air updates
- `docs/ART_PIPELINE.md`: art and avatars
- `docs/plan/`: feature plans

Skip `.claude/worktrees/` when searching; it holds copies of the repo.
