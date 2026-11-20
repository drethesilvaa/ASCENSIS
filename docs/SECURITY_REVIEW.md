# Security review — 2026-11-20

Self-contained offensive/defensive pass against the local dev stack (Postgres on `localhost:5544`, API on `localhost:3333`, fantasy edition, commit state as of this date). Combined a static read of the security-relevant code (`common/auth.ts`, `modules/auth/*`, `config/env.ts`, `common/mail-templates.ts`, `modules/moderation`, `modules/coach`, `modules/editions`, `modules/integrations`, `modules/users/photos.controller.ts`) with live HTTP attacks against the running server using two throwaway accounts, which were deleted afterward. No production system, third party, or real user data was touched.

## Summary

The API is unusually well hardened for its stage. No exploitable vulnerability was found in authentication, session handling, authorization, or injection surfaces. The findings below are mostly minor/hardening items and one real dependency-chain action item, not live holes.

| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | Three known CVEs in build/dev-tooling transitive deps (`effect`, `glob`, `minimatch`) | Low–Medium | Fixed — pnpm overrides in `pnpm-workspace.yaml`; `pnpm audit --prod` clean |
| 2 | Password-reset endpoint has a small timing gap between known/unknown email | Low | Fixed — token + email now produced off the response path |
| 3 | CORS reflects any `Origin` with `CORS_ORIGINS=*` (dev only) | Informational | By design, verify prod config |
| 4 | JWT role claim can be stale for up to 15 minutes after a role change/ban | Low | Accepted — documented below (no ban/role-change action exists yet) |
| 5 | `EDITION_TRANSFER_SECRET` silently falls back to `JWT_ACCESS_SECRET` if unset | Low (config footgun) | Fixed — fallback removed; declared in `render.yaml` |
| 6 | Stored content (display names, notes) is not sanitized server-side; safety net is consumer-side escaping | Informational | Verify |

Nothing above required write access to break; all were probed read-only or with disposable accounts.

## What was tested and held up

- **Password storage** — Argon2id with OWASP-recommended parameters (19 MiB, t=2, p=1). Login uses a precomputed dummy hash so a nonexistent-email login takes the same code path/time as a wrong password — classic enumeration vector, closed correctly.
- **JWT handling** — `alg: none` forgery, signature stripping, and garbage/tampered tokens were all rejected (401). Verification is done with `jwt.verifyAsync` against a fixed secret/algorithm, not trusting the token's own `alg` header.
- **Refresh token rotation** — Confirmed theft-detection works as designed: replaying an already-rotated refresh token doesn't just fail, it revokes the *entire token family*, including the token that had legitimately replaced it. One stolen/replayed refresh token kills the whole session tree.
- **IDOR / authorization** — Tried to read another athlete's coach-client activity feed without consent (404, correctly gated on an active `CoachConsent` row), tried staff-only endpoints as a normal user (`/staff/reviews`, `/coach/attestations/review`) → 403. Role checks via `@Roles()` + the global `JwtAuthGuard` were consistent everywhere sampled.
- **Mass assignment** — Tried to set `"role":"ADMIN"` on registration; Zod schemas strip unknown keys by default, so it was silently ignored. Account came back as `USER`.
- **Injection** — SQL-injection-style payloads in the login/register `email` field were blocked by schema validation before reaching Prisma (which uses parameterized queries throughout — no `$queryRaw`/`$executeRaw` anywhere in the codebase, so there's no raw-SQL surface at all). NoSQL/prototype-pollution-style JSON bodies (`{"$ne":null}`, `__proto__` payloads) were rejected by Zod's type checks.
- **Rate limiting** — `/auth/login` is capped at 10 req/min per client; hammering it past that returned `429` consistently. Other routes sit behind a global 300/min ceiling.
- **File upload (`PUT /me/photo`)** — Base64 is regex-validated before decoding, decoded size is capped, and the JPEG is re-encoded server-side (`cleanJpeg`) rather than stored as-is, which also strips embedded EXIF/metadata and any polyglot file tricks. `GET /photos/:id` only accepts a `ParseUUIDPipe`-validated id — path traversal and SQLi-style ids were rejected with 404 before reaching the DB.
- **Email-link pages (`/links/:action`)** — These serve raw HTML to anyone and take a `token` query param, so they're a natural XSS/open-redirect target. The action is restricted to a hardcoded whitelist, the token is regex-validated (`^[A-Za-z0-9_-]{20,256}$`) before any reflection, and every value that *is* reflected goes through manual HTML-escaping. Live `<script>` and unlisted-action payloads both came back as plain 404s with nothing reflected.
- **Transactional emails** — `mail-templates.ts` escapes every interpolated value (names, URLs) and validates that action URLs are `http(s)` before rendering, so a malicious `displayName` can't inject HTML/header content into an email sent to another user (e.g. a coach-invite email).
- **Error handling** — Forced a few error paths; the global exception filter never leaks a stack trace or internal error message to the client — unexpected errors always collapse to a generic 500 with Sentry capturing the real detail server-side only.
- **Security headers** — `helmet()` is active: CSP, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy: no-referrer`, COOP/CORP all present on every response checked.
- **Body size limits** — A 5MB JSON payload to `/auth/register` was rejected with `413` before being parsed (1MB global limit).
- **Business-logic abuse (games/activities)** — Sudoku solve submissions are verified server-side against the actual puzzle (clue consistency, uniqueness, row/col/box validity) rather than trusting a client-asserted "solved" flag. Activity logging has sane numeric bounds (reps, duration, heart rate, etc. all clamped), so there's no obvious route to mint unlimited XP by sending extreme values.
- **Account deletion** — Requires re-entering the current password even with a valid session token, so a hijacked access token alone can't be used to destroy the account.

## Findings in detail

### 1. Known CVEs in transitive dev/build dependencies (Low–Medium)
`pnpm audit --prod` surfaced three advisories, all several levels deep in build tooling rather than runtime request-handling code:
- **High** — `effect` ≤3.22.0 (ReDoS in `Schema.TemplateLiteral`), pulled in via `@prisma/client → prisma → @prisma/config`.
- **Moderate** — `glob` ≥9.0.0 ≤14.0.1 (AbortSignal cancellation bypass → post-timeout filesystem traversal), via the mobile app's Expo/Sentry build tooling.
- **Moderate** — `minimatch` ≥7.0.0 <11.0.1 (DoS via glob-part amplification), same chain.

None of these are reachable from an HTTP request to the running API — they're CLI/bundler-time packages (`prisma generate`, `expo`, Sentry's build plugins). Risk is mainly to the build machine/CI, not to production traffic. **Fix:** run `pnpm update` to pull patched versions, or `pnpm audit fix`, and re-run `pnpm audit --prod` until clean; re-check this after any dependency bump since the tree is large (778+ packages).

### 2. Password-reset timing gap (Low)
`login` uses a dummy-hash comparison so known/unknown emails take equal time. `request-password-reset` doesn't do the equivalent — it returns `204` either way (good, no status-code leak), but a known email does one extra DB read + queues a `mail.send()` call, while an unknown email returns immediately. Measured: ~3.7ms (unknown) vs ~11ms (known) locally, with no load on the box. This is a classic, low-severity user-enumeration side channel; real-world exploitability depends on network jitter swamping ~7ms, but it's cheap to close.
**Fix:** await a constant-shaped dummy operation (e.g. a fixed-cost no-op hash or a `Promise` timer) on the "unknown email" branch so both paths take comparable wall time, mirroring the `DUMMY_HASH` pattern already used in `login`.

### 3. CORS reflects any Origin in dev (Informational)
With `CORS_ORIGINS=*` (the dev default), `app.enableCors({ origin: true })` reflects whatever `Origin` header the caller sends, with no `Access-Control-Allow-Credentials`. Verified live: a request with `Origin: https://evil.example.com` got that origin echoed back in `Access-Control-Allow-Origin`. Since the API is Bearer-token-only (no cookies), a third-party site still can't ride an authenticated session — it would need a valid access token of its own — so this isn't a live cross-site attack path. It *is* exactly what `CORS_ORIGINS=*` is documented to do, and `config/env.ts` already refuses to boot in `NODE_ENV=production` with a wildcard origin. **Action:** no code change needed; just confirm the real production/staging deployment's `CORS_ORIGINS` env var is actually set to the app's real origins before go-live (the Render config should set this explicitly).

### 4. Stale role claim in access tokens (Low)
`JwtAuthGuard` trusts the `role` baked into the access token at issue time (`common/auth.ts:64`) rather than re-reading it from the database per request. If an admin demotes a user, bans them, or a user's role otherwise changes, any access token issued before that change keeps working with the old role for up to its remaining TTL (15 minutes, `JWT_ACCESS_TTL`). This is a deliberate, common trade-off (stateless auth vs. a DB hit per request) and 15 minutes is a short blast radius, but it's worth being explicit about for the one case that matters most: banning/blocking a misbehaving account. **Options, in order of effort:** (a) accept it — document that a ban/role-change takes up to 15 min to fully propagate; (b) shorten `JWT_ACCESS_TTL` further for extra safety margin; (c) add a lightweight per-request check for a `bannedAt`/role-version flag (e.g. cache-backed) for the specific case of account suspension, without going back to a full DB read on every request.

### 5. `EDITION_TRANSFER_SECRET` fallback (Low, config footgun)
`EditionsController.transferSecret()` falls back to `JWT_ACCESS_SECRET` if `EDITION_TRANSFER_SECRET` is unset (`modules/editions/editions.controller.ts:41`). The env schema already requires a dedicated 32+ char `EDITION_TRANSFER_SECRET` in production and flags its absence — so this fallback can only matter in dev — but if it ever silently applied in a real deployment, exporting data on one edition and importing on the other would actually use each deployment's *own* `JWT_ACCESS_SECRET` rather than a value shared between Fantasy and Reality, which would just break the transfer (HMAC mismatch) rather than leak anything. Low severity, but the fallback masks a misconfiguration that would otherwise fail loudly. **Fix:** remove the fallback (or make it throw) so a missing `EDITION_TRANSFER_SECRET` in any environment other than local dev fails fast and visibly instead of quietly producing undeliverable transfer bundles.

### 6. No server-side content sanitization on free-text fields (Informational)
Fields like `displayName`, activity `notes`, and report `details` are stored exactly as submitted (confirmed live: a `displayName` of `<script>alert(1)</script>` was accepted and stored verbatim). This is not a vulnerability in the API itself — Prisma params prevent SQL injection, and the two template-rendering paths that exist (transactional HTML emails, the `/links` pages) both escape on output. The residual risk is entirely in *future* unaudited surfaces: any new admin web console, CSV/report export rendered as HTML, or any other consumer of this data that renders it without escaping. React Native's text components aren't vulnerable to HTML injection the way a web `innerHTML` would be, so the mobile app itself is a non-issue; the staff/admin console mentioned as a "next step" in `STATUS.md` is the thing to build this habit into from day one. **Recommendation:** no change needed now; when the staff console (or any future web surface) is built, treat every stored free-text field as untrusted on output, same as the email templates already do — don't rely on this review to mean the data is "clean" at rest.

## Resolution — 2026-11-20

- **Finding 1:** `pnpm-workspace.yaml` now overrides `effect` to ≥3.22.1, `glob` to ≥14.0.2 and `minimatch` to ≥11.0.1. `pnpm audit --prod` reports no known vulnerabilities. Remove the overrides once Prisma/Expo/Sentry ship patched ranges themselves.
- **Finding 2:** `AuthService.requestPasswordReset` returns right after the single user lookup for both known and unknown addresses; issuing the token and sending the email happen in the background (errors are logged, never returned). This also hides the much larger gap a real Resend call would have added in production.
- **Finding 4 (accepted):** a role change or suspension takes up to `JWT_ACCESS_TTL` (15 min) to reach access tokens already issued. Today the API has no endpoint that changes a user's role or bans an account, so nothing is affected. Whoever adds one must also revoke the user's refresh tokens (`TokensService.revokeAll`) and, if it must take effect immediately, add the per-request suspension check from option (c).
- **Finding 5:** `EditionsController` no longer falls back to `JWT_ACCESS_SECRET`; a missing `EDITION_TRANSFER_SECRET` gives a 503 and an error log. The production check also rejects the `change-me` placeholder. `render.yaml` did not declare the variable at all, so production would have refused to boot; both services now declare it (`sync: false`) and it must be set to the same value on both. `.env.example` and the test setup carry it too.

## What was not covered

- **Production/Render deployment** — nothing here touched the live/staging environment; `render.yaml`'s configuration (secrets, CORS origins, `EDITION_TRANSFER_SECRET`) should get the same checks before go-live (several are already enforced at boot by `config/env.ts`'s production validation, which is a good safety net).
- **Mobile app binary / OTA update channel, push notification payloads, HealthKit/Health Connect data handling** — out of scope for this pass (API-focused); `STATUS.md` already flags these as unverified on-device.
- **Staff/admin content-management endpoints** (`/admin/*`) — confirmed they require `@Roles(Role.ADMIN)` via code read, not separately fuzzed live since no admin test account was created (would have required `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` or a manual DB promotion).
- **Imports module** (CSV/FitNotes/Hevy/Strong import) — schema-level validation looked bounded (regex-anchored, size-capped) on a read; not exercised live with adversarial CSV payloads (zip bombs, formula injection via `=1+1` cells, pathological regex backtracking inputs).
- **Full dependency tree** — `pnpm audit --prod` only; a `pnpm audit` including devDependencies may surface more (lower-risk, build-time-only) advisories.
- **Load/DoS testing** — rate limiting was confirmed to engage, but no sustained load test was run against the throttler or the DB connection pool.

## Suggested next steps, in priority order

1. `pnpm update` (or targeted overrides) to clear the `effect`/`glob`/`minimatch` advisories, then re-run `pnpm audit --prod`.
2. Add timing-equalization to `request-password-reset`'s unknown-email branch (finding 2).
3. Make the `EDITION_TRANSFER_SECRET` fallback fail loudly instead of silently substituting `JWT_ACCESS_SECRET` (finding 5).
4. Decide and document the acceptable propagation delay for role/ban changes (finding 4); revisit if/when a moderation "ban" action is added that needs to take effect immediately.
5. Before any production deploy: confirm `CORS_ORIGINS`, `EDITION_TRANSFER_SECRET`, `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET`, and `RESEND_API_KEY` are all real, distinct, non-placeholder values on Render — `config/env.ts` will refuse to boot otherwise, which is the right failsafe; this step is really just "trust that check."
6. When building the staff/admin web console (already on the `STATUS.md` roadmap), carry over the same output-escaping discipline used in `mail-templates.ts` and `links.controller.ts` for every free-text field it renders.

**Not verified:** this review is static reading plus live testing of the Fantasy-edition dev server only; the Reality-edition deployment, the production Render environment, and the mobile client were not exercised.
