# Auth security audit: sign-up, sign-in, reset (2026-12-08, revised after review)

Scope: `apps/api/src/modules/auth/*`, `apps/api/src/common/auth.ts`, `apps/api/src/bootstrap.ts`, `apps/mobile/src/app/(auth)/*`, `apps/mobile/src/api/storage.ts`.
Method: code read only. Nothing was run or pen-tested. Competitor notes are from general knowledge of these apps, not checked against their current builds.

## What is already good

| Area | What the code does | Standard |
|---|---|---|
| Password hashing | Argon2id, m=19 MiB, t=2, p=1 | OWASP Password Storage cheat sheet minimum |
| Password policy | Min 10, max 128, no composition rules | Length over complexity, as NIST advises. **Not** NIST-compliant: SP 800-63B-4 (2025) asks for 15+ when the password is the only factor. 10 is a deliberate tradeoff for a consumer app |
| Login timing | Dummy hash checked for unknown emails | Prevents user enumeration by timing |
| Reset request | Same response and timing for unknown emails; email sent off the response path | OWASP Forgot Password cheat sheet |
| Reset / verify tokens | 32 random bytes, stored as SHA-256, single use, 1 h / 24 h expiry | OWASP |
| Email links | GET never consumes a token (mail scanners can't burn it) | Good practice, often missed |
| Sessions | 15 min access JWT, rotating single-use refresh tokens, reuse revokes the whole family | OAuth 2.0 Security BCP (RFC 9700) |
| Password change / reset | Revokes all sessions | OWASP |
| Token storage (app) | Keychain / Keystore via `expo-secure-store` | OWASP MASVS-STORAGE |
| Refresh on the app | Single-flight: concurrent 401s share one refresh (`apps/mobile/src/api/client.ts`) | Avoids false reuse detection |
| Email normalisation | `trim().toLowerCase()` in the zod schema before every lookup | |
| Transport | `helmet` (its default `Referrer-Policy: no-referrer` also covers the `/links` pages that carry tokens), `trust proxy` pinned to a hop count (`TRUST_PROXY_HOPS`, default 1, never `true`), production refuses `CORS_ORIGINS=*`, separate access and refresh secrets of 32+ chars, checked at boot | |
| Email verification | Required before the app is usable | |

This is a stronger base than most indie apps. The gaps below are mostly about attacks at scale and features users now expect.

## Findings, most important first

### 1. No per-account brute-force protection (High)
`AUTH_LIMIT` is 10 requests/min **per IP** (`@nestjs/throttler`, in-memory). Credential stuffing uses thousands of IPs, so one account can be tried thousands of times a minute. The in-memory store also resets on deploy and isn't shared if you ever run 2+ API instances.
**Fix:** count failed logins per email (DB table or Redis) and apply growing delays after ~5 failures (e.g. 1 min, 5 min, 15 min). Store a `nextAllowedAt` per email and answer `429` at once while it is in the future. Never `sleep()` in the handler: held connections turn stuffing into a DoS. Key it on the normalised email. Don't hard-lock the account (that lets attackers lock people out); send a "someone is trying to sign in" email instead. Move the throttler store to Redis if you scale out.

### 2. Breached passwords are accepted (Medium-High)
NIST 800-63B requires checking new passwords against known-breached lists. Today `password123456` passes.
**Fix:** on register, reset and change-password, check the Have I Been Pwned range API (k-anonymity: only the first 5 chars of the SHA-1 leave the server). Fail open if HIBP is down. Also block passwords equal to the email or display name.

### 3. Sign-up reveals whether an email has an account (Medium)
`register` answers 409 "An account with this email already exists", while reset carefully hides this. Anyone can check if a person uses Ascensis.
**Fix (additive):** keep the 409 for old builds but rate-limit it hard, or move to: always answer "check your email", and email the existing owner "you already have an account, sign in or reset". This changes the UX (no instant session after register), so it's a product decision. If you do it, re-registering an email that is still unverified must resend the verification email or replace the pending account (rate-limited), or someone who abandoned sign-up or mistyped their password is stuck.

### 4. Email squatting by unverified accounts (Medium)
Someone can register a victim's email. The account stays unverified forever and the real owner gets 409.
**Fix:** delete accounts that never verified after 7 days, and/or let a password reset on an unverified account mark the email verified (the reset link proves inbox ownership). That reset must also wipe what a squatter could have planted on the record: display name and profile, referral/club joins, linked sign-in providers (once OAuth exists), and every session and token.

### 5. No bot protection on register / reset (Medium)
Each register sends an email, so bots can use you as a spam relay and hurt your sender reputation.
**Fix:** Apple App Attest + Google Play Integrity (Expo's `@expo/app-integrity`; check the name on npm before installing), or Cloudflare Turnstile on the web. Per-email cap on reset/verification emails (e.g. 3 per hour).

### 6. No second factor, no passkeys, no social sign-in (Medium, product)
Users reuse passwords; one leak elsewhere = account taken.
**Fix, in order of value per effort:**
1. **Sign in with Apple + Google.** Most of your users will pick them, fewer passwords to protect. If you add Google, App Store rule 4.8 requires Sign in with Apple too.
2. **Passkeys** (WebAuthn; `react-native-passkey`). Phishing-proof, and Apple/Google push them hard.
3. **Optional TOTP 2FA** for people who want it, plus recovery codes. Low adoption for a fitness app, so lower priority.

### 6b. Argon2id can be used to exhaust memory (Medium-High)
Each hash takes 19 MiB. Nothing caps how many run at once, so ~100 concurrent logins/registers ≈ 2 GB and can OOM-kill the container.
**Fix:** a per-instance semaphore (e.g. 8–16 hashes at once, sized to the container's RAM) around `hash`/`verify`, answering 503 with `Retry-After` when the queue is full.

### 6c. Custom URL scheme carries the reset token (Medium)
Email links go to an https page (good), but that page then hands the token to `ascensisreality://reset-password?token=…`. On Android any app can register the same scheme and receive the token.
**Fix:** iOS Universal Links (`associatedDomains`) and Android App Links (`intentFilters` with `autoVerify`) on the links domain, so the https link opens the app directly. Keep the scheme hand-off as a fallback for old builds.

### 6d. Refresh race across app restarts (Low-Medium)
The app is single-flight within one process, but a refresh whose response is lost (flaky network, app killed mid-request) leaves the app holding a rotated token; its next refresh revokes the family and signs the person out.
**Fix:** allow a 10 s grace window in which the token just rotated may be presented once more and gets the same new pair back, instead of revoking the family.

### 6e. To check (not verified)
- `TRUST_PROXY_HOPS` must equal the real proxy count in production. Behind Traefik only, 1 is right. If Cloudflare is also in front, set 2, or the rate limit keys on the proxy's IP.
- `User.email` is a plain `@unique`. Correct as long as every write goes through the lowercasing schema (staff tools, scripts, imports too). A `lower(email)` unique index would make it certain.
- iOS Keychain entries survive uninstall. A reinstall may find an old refresh token; clear secrets on the first launch after install if that's not wanted.

### 7. No security notifications (Low-Medium)
No email on password change, reset, or sign-in from a new device.
**Fix:** send "your password was changed, wasn't you? reset here" and "new sign-in on iPhone, Lisbon". Cheap, and catches takeovers early.

### 8. No session list for the user (Low)
`RefreshToken` already stores `userAgent` per family. Add `GET /auth/sessions` and `DELETE /auth/sessions/:familyId` and a "Devices" screen in settings ("sign out everywhere").

### 9. Smaller items (Low)
- Requesting a new reset link doesn't invalidate earlier unused ones; invalidate older tokens when issuing a new one.
- Login doesn't rehash when Argon2 parameters change (`needsRehash`). Only matters if you raise them.
- Role is in the access JWT, so a demoted admin keeps rights up to 15 min. Acceptable; check `role` from DB on `/admin/*` if you want it immediate.
- Refresh tokens live 30 days with no absolute limit per family; consider a 90-day cap on the family.
- Sign-up screen: add a password strength hint (e.g. `zxcvbn-ts`) and a show/hide toggle if not present.
- Check `CORS_ORIGINS` is not `*` in production.

## What competitors do (unverified, from general knowledge)

| App | Sign-in options | Extras |
|---|---|---|
| Strava | Email + password, email one-time code, Apple, Google, Facebook | New-device emails, device list |
| Duolingo | Email/username + password, Apple, Google, Facebook | Signs up before asking for credentials (account created after the first lesson) |
| MyFitnessPal | Email + password, Apple, Google, Facebook | Email verification |
| Habitica | Username/email + password, Apple, Google | API tokens for power users |
| Fitbod / Hevy | Apple, Google, email | Mostly social sign-in |

Common pattern: **Apple + Google first, email second**, and passwordless one-time codes rising. Nobody in this category forces 2FA. Ascensis is ahead of most on token handling and hashing, and behind on sign-in options and account-takeover alerts.

## Suggested order

0. **Done 2026-12-08.** Under an hour: Argon2 semaphore (6b), confirm `TRUST_PROXY_HOPS` in production (6e)
1. **Done 2026-12-08** (see STATUS.md). Per-account login throttling, new-device / password-changed emails, per-email mail caps of 3/hour (findings 1, 7, part of 5)
2. HIBP check (2)
3. Unverified-account cleanup + reset verifies email (4)
4. Sign in with Apple + Google (6)
5. App Attest / Play Integrity (5), Universal / App Links (6c), refresh grace window (6d)
6. Device list (8), passkeys (6)
7. Enumeration change on register (3), after deciding the UX

All of these are additive on the API, so old app builds keep working.
