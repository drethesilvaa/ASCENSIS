# Billing — paid features

Status as of 2026-11-20: **gating built and switched off.** Challenges and Coach are monthly paid features, but `BILLING_ENFORCED=false`, so everyone (internal testers) uses them free. No store purchases exist yet.

## What exists

### API (`apps/api`)

| Piece | Where |
|---|---|
| `Entitlement` model, `PaidFeature` (`challenges`, `coach`) and `EntitlementSource` (`store`, `comp`) enums | `prisma/schema.prisma`, migration `20261120010000_entitlements` |
| `BILLING_ENFORCED` env flag (default `false`) | `src/config/env.ts`, `render.yaml` (both services, `"false"`) |
| `EntitlementsService`: `summary(user)`, `has(user, feature)` | `src/modules/billing/entitlements.service.ts` |
| `@RequiresFeature('challenges' \| 'coach')` guard: 402 `{ code: 'subscription_required', feature }` | `src/modules/billing/requires-feature.ts` |
| `GET /me/entitlements`, `POST /admin/entitlements/comp`, `DELETE /admin/entitlements/comp/:userId/:feature` | `src/modules/billing/billing.controller.ts` |
| e2e tests | `test/billing.e2e-spec.ts` |

Rules:
- Flag off → every feature reports `active: true, source: 'beta'`; the guard always passes.
- Flag on → needs an `Entitlement` row with `expiresAt` null or in the future. `ADMIN` role always passes (`source: 'staff'`).
- One row per `(userId, feature, source)`, so a store subscription and a comp grant can coexist.

Gated routes (paying side only; the receiving side stays free so payers can invite others):
- **challenges**: `POST /challenges` (create). Listing, viewing, joining, leaving are free.
- **coach**: `POST /coach/attestations/invite`, `GET /coach/clients`, `GET /coach/clients/:clientId/activities`, `POST /coach/competition-results`. Athlete side (accept, respond, consent, list) is free.

Comp grant example (admin token):

```http
POST /api/v1/admin/entitlements/comp
{ "userId": "<uuid>", "features": ["coach", "challenges"], "expiresAt": "2027-03-01T00:00:00Z", "note": "beta tester" }
```

### Mobile (`apps/mobile`)

| Piece | Where |
|---|---|
| `Entitlements`, `FeatureAccess`, `PaidFeature` types | `src/api/types.ts` |
| `useEntitlements()` (query key `['entitlements']`) | `src/api/hooks.ts` |
| `useFeatureAccess`, `<PaidGate>`, `<Paywall>`, `PAID_FEATURES` copy | `src/components/billing/PaidGate.tsx` |
| Wrapped screens | `challenges/new.tsx`, `coaching/invite.tsx`, `coaching/[clientId].tsx`, `coaching/result.tsx` |
| Lock icon on entry buttons | `challenges/index.tsx`, `coaching/index.tsx` |

`useFeatureAccess` returns `true` while loading or on error: the API is the enforcer, the app never locks anyone out by mistake. The paywall currently only says "Subscriptions open soon" (no buy button).

## What's left

### 1. Store products
- [ ] App Store Connect: create a subscription group with monthly auto-renewing products, e.g. `ascensis.challenges.monthly`, `ascensis.coach.monthly` (and optionally a bundle). Repeat per edition (fantasy / reality) since they are separate apps.
- [ ] Google Play Console: matching subscriptions + base plans.
- [ ] Decide prices and whether there's a free trial / bundle.

### 2. RevenueCat
- [ ] Create the RevenueCat project, add the iOS and Android apps (one per edition), link store credentials.
- [ ] Entitlements in RevenueCat named exactly `challenges` and `coach`, mapped to the products.
- [ ] Use the API user id as the RevenueCat **App User ID** (`Purchases.logIn(user.id)` after sign-in, `logOut()` on sign-out), so webhooks map straight to `Entitlement.userId`.

### 3. API: webhook
- [ ] Add `REVENUECAT_WEBHOOK_SECRET` (optional) to `src/config/env.ts`; require it in production once `BILLING_ENFORCED` is on.
- [ ] `@Public() POST /billing/revenuecat/webhook` in the billing module: check the `Authorization` header against the secret, then for events `INITIAL_PURCHASE`, `RENEWAL`, `PRODUCT_CHANGE`, `UNCANCELLATION`, `EXPIRATION`, `CANCELLATION`, `BILLING_ISSUE`: upsert `Entitlement { userId: app_user_id, feature, source: 'store', expiresAt: expiration_at_ms, reference: transaction id }`. Cancellation keeps access until `expiresAt`; expiration/refund sets `expiresAt` to now.
- [ ] Map product id → feature (a bundle grants both).
- [ ] Make it idempotent (store the event id, or rely on upsert by `(userId, feature, 'store')`).
- [ ] e2e test with a sample webhook payload.

### 4. Mobile: purchase flow
- [ ] `pnpm add react-native-purchases` (+ `react-native-purchases-ui` if using RevenueCat paywalls). Native module → **needs a new EAS build**; load it conditionally like the document picker (commit `eb4fde0`) so older binaries don't crash.
- [ ] Configure with the per-edition public SDK keys (in `app.config.ts` `extra`).
- [ ] Replace the "Subscriptions open soon" notice in `Paywall` with the offering's price and a Subscribe button; on success, `queryClient.invalidateQueries({ queryKey: ['entitlements'] })` (the webhook may lag a few seconds, so poll briefly or trust `customerInfo.entitlements.active` for the UI only).
- [ ] "Restore purchases" button (required by Apple).
- [ ] Settings: a "Subscription" row showing active features, renewal date and a link to manage the subscription in the store.
- [ ] Handle a 402 `subscription_required` from any request by routing to the paywall (e.g. in the mutation error handler).

### 5. Testing payments without charging anyone
- [ ] iOS: sandbox testers in App Store Connect; TestFlight purchases are free and renew fast (monthly ≈ 5 min).
- [ ] Android: license testers in Play Console + internal testing track.
- [ ] Test with `BILLING_ENFORCED=true` on a staging/local API only.

### 6. Launch
- [ ] Comp grants for existing testers who should keep free access (`POST /admin/entitlements/comp`), ideally with an `expiresAt`.
- [ ] Optional: an admin screen in `staff/` for comp grants instead of raw HTTP.
- [ ] App Store review: subscription terms, privacy policy and EULA links on the paywall.
- [ ] Set `BILLING_ENFORCED="true"` in `render.yaml` / Render dashboard. **Only after purchases work in production**, or nobody can get access.
- [ ] Decide what happens to challenges a user created while in beta (they keep running; only creating new ones is gated).
