# Ascensis security audit — 2026-12-12

## Executive summary

This was a source-level and local-test defensive audit of the Ascensis monorepo. The API has a good baseline: authentication is global, authorization is tested, passwords use Argon2, refresh tokens rotate and detect reuse, inputs use Zod, photos are ownership-checked and sanitized, and unexpected errors are not returned to clients.

No unauthorised data access or progression-forging exploit was reproduced in the available local test suite. Two risks should be addressed before treating the production deployment as launch-ready:

1. Production billing is currently configured fail-open (`BILLING_ENFORCED=false`), so paid features are available without an entitlement.
2. Large authenticated imports and signed edition-transfer bundles can consume substantial CPU, memory, database time, and request capacity without endpoint-specific throttling or expansion/row limits.

The dependency audit could not complete within 30 seconds because the package registry request did not return; dependency vulnerability status is therefore not verified by this run.

## Scope and method

- Reviewed `apps/api`, `apps/mobile`, `packages/engine`, deployment/configuration files, Prisma access patterns, auth/session code, webhook handling, uploads/imports, and staff/org boundaries.
- Ran safe local checks only; no external host scanning, credential attacks, destructive testing, or production requests were performed.
- Ran the repository's authorization and launch-hardening test coverage indirectly through the API test suite.
- Commands/results:
  - `pnpm --filter @ascensis/api test`: **70 passed**.
  - `pnpm --filter @ascensis/engine test`: **435 passed**.
  - `pnpm lint`: **0 errors**, warnings only.
  - `pnpm typecheck`: **failed** on existing engine/API generated-contract drift (`ownedStickerIds`, `SPORT_STICKERS`, `stickerProgress`, and `pinnedSticker`). This is not itself a confirmed security vulnerability, but it weakens release confidence.
  - `pnpm --filter @ascensis/api db:validate`: Prisma schema validation passed, but migration status/diff could not connect to PostgreSQL at `localhost:5544`.
  - `pnpm audit --prod --json`: timed out after 30 seconds; advisory results are **not verified**.

## Findings

### S1 — Paid features are fail-open in the production deployment configuration

**Severity:** High if subscriptions are meant to be enforced at launch; otherwise accepted temporary business risk.

**Evidence:** `render.yaml:49-51` sets `BILLING_ENFORCED` to `"false"`. The API's paid-feature guard intentionally allows access while this flag is off (`apps/api/src/modules/billing/requires-feature.ts`). The config comment says this makes Coach/Organisations free for everyone.

**Impact:** Anyone with an account can use paid functionality without a RevenueCat/store entitlement. This is an authorization/business-control bypass, not a way to become an admin.

**Fix:** Set the production value to `true` before paid launch and verify both a non-entitled and entitled account in an end-to-end deployment test. Prefer a fail-closed production guard that refuses startup when billing is expected to be enforced but `BILLING_ENFORCED` is false. Keep internal/test environments explicitly separate.

### S2 — Large import and transfer requests have denial-of-service potential

**Severity:** Medium.

**Evidence:**

- CSV import accepts up to 4,000,000 characters and processes/parses and writes synchronously in `apps/api/src/modules/imports/imports.controller.ts:13,84-131`.
- Edition transfer accepts a 12,000,000-character base64 bundle and calls `gunzipSync` before parsing in `apps/api/src/modules/editions/editions.controller.ts:16-17,26-34`.
- The bundle arrays and nested sets have no explicit count limits. The global throttler is 300 requests/minute (`apps/api/src/app.module.ts:83`), while these routes have no tighter `@Throttle` limit.
- The JSON body limit is 1 MB (`apps/api/src/bootstrap.ts:18-19`), but the declared import limit is larger; the current limit therefore relies on parser rejection rather than a route-specific resource policy.

**Impact:** An authenticated user can submit repeated large requests or a valid signed, highly-compressible transfer bundle and tie up event-loop CPU, memory, database connections, and progression transactions. This is primarily an availability risk.

**Fix:** Add route-specific throttles and concurrency limits; cap CSV rows, fields, nested sets, and total parsed groups; cap decompressed transfer bytes and every array/nested array count before materializing JSON; reject pathological compression ratios; move imports to a bounded background job if they remain expensive; and add metrics/alerts for duration, bytes, rows, and failures. Consider a separate larger body parser only for the specific upload route, not a global ceiling.

### S3 — Web builds store bearer tokens in `localStorage` if web is shipped

**Severity:** Low/Medium, conditional on deploying the Expo web target to untrusted browser origins.

**Evidence:** `apps/mobile/src/api/storage.ts` uses `expo-secure-store` on native but `globalThis.localStorage` on web. The client stores access and refresh tokens there (`apps/mobile/src/api/client.ts`). The source comment says web is a development convenience, not a shipping target.

**Impact:** Any XSS or compromised third-party script running in the web origin can read the refresh token and impersonate the user until session revocation. This is not a native iOS/Android issue.

**Fix:** Keep web disabled/not shipped, or use an HTTP-only, Secure, SameSite refresh cookie with CSRF protection and keep the access token in memory. Add a CI/release assertion that the production web target cannot be enabled accidentally.

### S4 — Release confidence is reduced by typecheck and environment-verification failures

**Severity:** Low security-process finding.

**Evidence:** `pnpm typecheck` fails in the API because the built engine/API Prisma contracts are out of sync. Database migration verification could not complete because PostgreSQL was unavailable. Dependency advisory scanning timed out.

**Impact:** A broken build or unverified migration/dependency state can allow security fixes to be omitted from a release or make the audited source differ from the shipped artifact.

**Fix:** Run `pnpm engine:build` in the verification pipeline before API/mobile typecheck; regenerate Prisma client as part of the build; run migration validation against an ephemeral PostgreSQL service; and make dependency auditing a network-enabled CI job with a bounded retry/failure policy.

## Controls that passed review

- Global JWT guard and role checks are registered in `apps/api/src/app.module.ts`; routes default to authenticated.
- Passwords use Argon2 and reset/verification tokens are random, hashed at rest, expiring, and single-use.
- Refresh-token rotation detects reuse and revokes the token family.
- API clients send bearer tokens rather than cookies, reducing browser CSRF exposure for the API.
- Authorization tests cover cross-user activity/results/notification/progression access, staff routes, forged progression fields, duplicate/replayed activities, and quest double-claims.
- RevenueCat webhook authorization uses an exact length check plus `timingSafeEqual`; user IDs are UUID-filtered before synchronization.
- Helmet, explicit production CORS validation, proxy-aware rate limiting, generic 500 responses, and sanitized JPEG handling are present.

## Prioritized remediation plan

### Before paid production launch

1. Set `BILLING_ENFORCED=true` in the production secret/config store and add a deployment smoke test for entitled versus non-entitled users.
2. Add import/transfer throttles and hard resource limits, including decompressed-size and array-count limits.
3. Repair the engine build/generated Prisma drift and require `typecheck`, API tests, and migration validation in CI.
4. Complete `pnpm audit --prod` in CI; remediate or explicitly risk-accept every high/critical advisory.

### Next hardening cycle

1. Add request metrics for rejected/large imports, transaction duration, event-loop lag, and database pool saturation.
2. Add adversarial tests for oversized CSVs, deeply/over-compressed transfer bundles, concurrent import requests, and subscription state transitions.
3. Confirm the production artifact contains only the Reality edition and that no web build is published unless its token model is redesigned.
4. Review staff/admin token lifetime and revocation expectations; current access tokens are short-lived but role changes are not instantly reflected in already-issued access tokens.

### Verification still required

- Authenticated dynamic testing against a staging deployment with two ordinary users, one admin, entitled/non-entitled billing accounts, and realistic proxy headers.
- PostgreSQL migration status/diff against the deployment database version.
- Full dependency advisory scan with registry access.
- Mobile native storage review on iOS and Android release builds, plus confirmation that no production web target is distributed.

