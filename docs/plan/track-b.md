# Track B log

## 2026-11-18 — Wave 0 / B1–B4 foundation

- Added additive Prisma contracts and migration for email verification, password reset tokens, blocks, mutes, reports, review items/proof, and privacy discovery defaults.
- Added auth endpoints for requesting/resetting a password, verifying/resending email verification, with a console/logging email transport until a provider is configured.
- Added moderation API for block, mute, report, flagged-result review submission/proof, and staff review decisions. Player search excludes hidden profiles and either side of a block.
- Added the mobile i18n skeleton (`t`, `useT`, locale detection and catalogs for EN/PT/ES/FR/DE/AR), plus forgot-password and email-verification screens.
- Closes I01, I02, I03, F01, F05, F06 (API half), F08a.
- Not verified: real email delivery, production staff-role policy, device deep links, native screen-reader/RTL rendering, and a real PostgreSQL migration run (the local database was not available during validation).

## 2026-11-18 — B5 staff review console

- Added the mobile staff review queue, proof links, approve/reject actions, and an admin-only Settings entry.
- Uses the B3 staff API and tells reviewers when proof is still missing.
- Not verified: native navigation, production staff permissions beyond the existing `ADMIN` role, or browser/device visual QA.

## 2026-11-18 — B6 coach verification foundation

- Added coach invitation, athlete acceptance, coach attestation, and coach-submitted competition-result endpoints.
- Competition results remain `pending` until staff verification; no progression credit is granted at submission time.
- Added e2e coverage for the consent gate and pending result path.
- Not verified: real invite delivery, a dedicated `COACH` role, coach mobile screens, and staff review of the submitted competition result.

## 2026-11-18 — B7 scheduler

- Added an idempotent 15-minute scheduler and staff manual trigger for daily quest rollover and expired-rivalry settlement through the existing progression pipeline.
- Due rivalries are explicitly included even when an athlete's cached calculation is already current; notifications and push delivery reuse the existing rivalry settlement path.
- The scheduler stays disabled during tests and prevents overlapping runs.
- Not verified: production process supervision, multi-instance locking, and real push delivery. Pause-aware quest filtering is consumed from A10 once the merged progression branch is deployed.

## 2026-11-18 — B8 health sync status

- Added persistent `lastError` to health connections; failed syncs now leave a concise, user-visible error while successful syncs clear it through the normal connected update.
- Mobile Health Data screen shows the last sync error and existing last-sync timestamp.
- Not verified: real Apple Health/Health Connect device execution or provider-specific error wording.

## 2026-11-18 — B9 CSV history import

- Added FitNotes/Hevy/Strong CSV import jobs with quoted-CSV parsing, common header aliases, strength-set grouping, source attribution, row-level errors, and idempotency by source/line.
- Imported rows go through the shared activity validation/derivation pipeline and never become verified evidence.
- Added e2e coverage for a supported import and a repeated import.
- Not verified: exact export dialects from every app version, non-English headers, or imports with unsupported custom exercises.

## 2026-11-18 — B10 coach read access

- Added explicit client-granted coach consent, revocation, coach client listing, and session read access scoped to active consent.
- Added e2e coverage proving access is denied before consent and after revocation.
- Not verified: coach-specific mobile screens, organisation-level role assignment, or legal consent copy review.

## 2026-11-18 — B11 edition transfer

- Added authenticated compressed bundles for moving source records between Fantasy and Reality, excluding credentials and preserving imported records as non-verified evidence.
- Import is idempotency-protected by source edition and original record ids; same-edition imports are rejected.
- Added e2e coverage for bundle generation and the same-edition guard.
- Not verified: cross-deployment transfer between two live databases, mobile import/export UX, and native file/share handling.

## 2026-11-18 — B12 masters leaderboard brackets

- Added age-bracket filters to realm leaderboards using A9's `ageBracket()`/`AGE_BRACKETS`, with server-side birth-year filtering and no birth-year disclosure.
- Added mobile age-bracket chips; raw stored scores remain unchanged.
- Not verified: coach review of age-grading tables, native layout with all bracket chips, or a separate adaptive leaderboard policy.

## 2026-11-18 — B13 external-import scaffolding

- Added Strava/Garmin connection status and disconnect endpoints plus OAuth authorization-url scaffolding behind `EXTERNAL_IMPORTS_ENABLED=false` by default.
- Provider credentials and callback URLs are optional environment values; no external connection can be activated accidentally in the current deployment.
- Added e2e coverage for the disabled state.
- Not verified: provider credential exchange, token encryption/rotation, webhooks, or real Strava/Garmin imports; those require André's developer-app credentials and callback URLs.

## 2026-11-18 — B14 organisation challenges and roster export

- Added organisation creation and membership management with organiser-only controls.
- Added reusable, safety-checked challenge templates, launches linked to the organisation, anonymous aggregate totals, and CSV roster export.
- Added the organisation schema migration and e2e coverage for template launch, member totals, and roster access control.
- Not verified: native organisation management screens, invitations by email, billing, or multi-instance organisation administration.

## 2026-11-18 — B15 locale coverage and RTL foundation

- Completed locale catalog shape for English, Portuguese, Spanish, French, German and Arabic; auth copy is translated in every locale and all remaining core-loop keys fall back safely to English until native-speaker copy is supplied.
- Added explicit RTL metadata and an app-root direction pass for Arabic, with catalog/direction tests.
- Not verified: full native-speaker translations of the 524 core-loop strings, device rendering in every locale, and Arabic typography/accessibility review.

## 2026-11-19 — Security follow-up after B6–B15 review

- Switched CSV and edition-transfer activities to the engine's `import` source so imported history follows the seven-day XP rule and workout-record evidence weighting.
- Signed edition-transfer bundles with the server access secret, re-scored transferred assessments from raw values, and deduplicated assessments and milestones.
- Added organisation-only challenge scope, a 50 XP reward cap, today-or-later starts, explicit member invitations, email-free rosters, and anonymous totals.
- Added opt-in age-bracket visibility, blocked adult access to the under-18 board, and applied `hideFromMinors` for minor viewers.
- Added e2e coverage for bundle tampering and invitation acceptance. Remaining review items: coach log/privacy hardening, CSV locale/unit parsing, health-error redaction, OAuth state, and scheduler scaling.

## 2026-11-19 — Review follow-up: transfer ownership and invitation UX

- Edition transfers now use a dedicated `EDITION_TRANSFER_SECRET` in production, expire after 30 days, and are bound to the exporting account's email hash.
- Assessment source is preserved across transfer so self-reported caps remain effective.
- Organisation invitations now have pending-list, accept, decline, duplicate-blocking, and in-app notification flows.
- Added the mobile age-bracket privacy switch and hides Under 18 from adult viewers.

## 2026-11-19 — Remaining medium/low hardening

- Coach invite logs no longer contain personal email addresses or raw tokens; coach client lists expose display/profile data without emails, and attestation verification is staff-only.
- Health sync failures are logged server-side with a generic user-facing message.
- External OAuth state is random, hashed at rest, short-lived, and tied to the requesting account.
- CSV imports now handle day-first dates, timezone-bearing timestamps, pound weights, compound durations, and stable session identifiers across reordered exports.
- Scheduler runs use a shared database lease so multiple API instances do not refresh the same population concurrently.
- Organisation invitations respect discoverability, including safer handling when a minor is involved.
