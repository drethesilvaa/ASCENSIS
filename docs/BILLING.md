# Billing: business model and paid features

> **2026-12-16: the app is becoming a free download.** Athletes pay for **Ascensis Pro** (€3.99/month, €29.99/year, 7-day trial) or **Lifetime** (one-time: "Founder's" €49.99 for 3 months after launch, then €79.99). The full plan, free/Pro split and paywall copy: `docs/plan/pro-and-lifetime.md`. The model, creator commission and legal texts below were updated for it.
>
> Built in the API (2026-12-16): `PaidFeature` value `pro`, products `ascensis.pro.monthly` / `.yearly` / `.lifetime` → RevenueCat entitlement and offering `pro`. Env `PRO_ENFORCED` (default `false`: everyone is Pro, no limits) and `LIFETIME_FOUNDER_UNTIL` (ISO date: label only, the price is always the store's). A store `pro` row with no expiry is Lifetime. An active Coach or Organisations plan includes Pro for the payer (`source: 'plan'`), never for organisation members. `FREE_LIMITS` in `entitlements.service.ts` (60 days history, 2 rivalries, 1 challenge created, 3 guilds joined / 1 created, 10 routes, 10 photos, 3 practice games a day) are enforced by the API since 2026-12-16 while `PRO_ENFORCED` is on (409 `pro_limit`; history endpoints return `historyFloor`). See `docs/STATUS.md`.

Status as of 2026-11-24: **subscriptions built (RevenueCat), billing still switched off.** `BILLING_ENFORCED=false` until the store products, RevenueCat and the Render variables are live.

Prices: Coach €9.99/month or €99.99/year; Organisations €19.99/month or €199.99/year; 7-day free trial on each. Product ids: `ascensis.coach.monthly`, `ascensis.coach.yearly`, `ascensis.organisations.monthly`, `ascensis.organisations.yearly` (Play: subscriptions `ascensis.coach` / `ascensis.organisations` with base plans `monthly` / `yearly`).

How it works: the app buys through `react-native-purchases` (`src/services/purchases.ts`, paywall in `PaidGate.tsx`), with the API user id as RevenueCat App User ID. RevenueCat offerings are named after the feature (`coach`, `organisations`) with a monthly and an annual package; entitlements are named `coach` and `organisations`. The API's `RevenueCatService` reads the subscriber from RevenueCat's REST API on every webhook (`POST /billing/revenuecat/webhook`) and when the app calls `POST /me/entitlements/refresh` after a purchase, and copies the entitlements into `Entitlement` rows (source `store`). Env: `REVENUECAT_WEBHOOK_SECRET` (exact Authorization header value), `REVENUECAT_SECRET_KEY` (sk_…); app: `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`.

Not done yet: per-payment revenue rows for creator commission on subscriptions (RevenueCat's dashboard has the revenue; referrals get `firstPaidAt` on the first paid period).

## The model

| What | Who pays | How | Price |
|---|---|---|---|
| **The app** | Nobody | Free download in the App Store and Google Play. Free accounts get the whole game with limits (`FREE_LIMITS`) and 60 days of history. | Free |
| **Ascensis Pro** | Athletes who want full history, no limits, stickers, leaderboard filters, exports, every class and profile path | Monthly or yearly auto-renewing subscription (7-day trial), or a one-time Lifetime purchase, bought in the app | €3.99 / month, €29.99 / year; Lifetime €49.99 "Founder's" for 3 months after launch, then €79.99 |
| **Coach** | Coaches (includes Pro) | Monthly or yearly subscription, bought in the app | €9.99 / month, €99.99 / year |
| **Organisations** | Whoever runs a club, team, gym, school or company (includes Pro for the owner only) | Monthly or yearly subscription, bought in the app | €19.99 / month, €199.99 / year |

- Being coached, joining an organisation or co-organising one stays free. The organisation owner's plan covers the organisation's tools, not Pro for its members.
- Prices are set in App Store Connect / Play Console; the app always shows the store's `priceString`. `LIFETIME_FOUNDER_UNTIL` only switches the "Founder's" label.
- Net per €29.99 yearly in Portugal: ≈ €24.38 after 23% VAT, ≈ **€20.72** after the 15% store fee (Small Business Program; 15% also after a subscriber's first year). Other countries differ by VAT.
- Store promo codes and offer codes can give Pro away or discount it for campaigns; free grants for testers and partners use `comp` rows (`POST /admin/entitlements/comp`).
- Terms (sections 3 and 4) and the privacy policy (RevenueCat) were updated on 2026-12-16 for this model, in EN and PT.

## Creators (influencers)

Creators are paid by us (commission and/or flat fee). Followers get no discount; they get a "Joined with <creator>" badge for entering the code.

**Two ways to count a creator's people, used together:**

1. **Store link** `…/api/v1/r/<code>` (in the creator's bio and posts). Phones go straight to their store with the creator's campaign tag: Apple `ct=creator-<CODE>` (needs `APP_STORE_PROVIDER_TOKEN`), Google `utm_campaign=<CODE>`. App Store Connect and Play Console then show downloads and proceeds per creator (totals only). Taps are counted per platform (link previews excluded; approximate).
2. **Creator code** typed at sign-up (or within 7 days, in Settings). The download is free, so a sign-up is not a sale: a referral counts as paying once `firstPaidAt` is set (first paid Pro, Coach or Organisations period, from the webhook).

Attribution lives in `Referral` rows, which outlive deleted accounts: a follower who signed up, or paid, keeps counting.

**Where:** staff screen Settings → Staff → Creators (create, store link, report link, totals, turn a code off); creators' private report page (`/creators/report/<token>`); API in `src/modules/referrals/`; routes in `docs/API.md`.

**Commission (decision, not code):** a share of the first year of net revenue from the creator's paying referrals (Pro, Coach and Organisations), for example 20%, rising to 25–30% above an agreed volume. Pay monthly, on payments older than the refund window (≈ 30 days). Until per-payment revenue rows exist (RevenueCat webhook `INITIAL_PURCHASE`, `RENEWAL`, `NON_RENEWING_PURCHASE`), take the amounts from RevenueCat's dashboard. A small flat fee per post plus a percentage is often easier for small creators.

## What exists

### API (`apps/api`)

| Piece | Where |
|---|---|
| `Entitlement` model, `PaidFeature` (`coach`, `organisations`, `pro`; `challenges` is retired but kept in the enum) and `EntitlementSource` (`store`, `comp`) | `prisma/schema.prisma`, migrations `20261120010000_entitlements`, `20261121160000_organisations_subscription` |
| `BILLING_ENFORCED` env flag (default `false`) | `src/config/env.ts`, `render.yaml` |
| `EntitlementsService`: `summary(user)`, `has(user, feature)` | `src/modules/billing/entitlements.service.ts` |
| `@RequiresFeature('coach' \| 'organisations')`, `subscriptionRequired()`: 402 `{ code: 'subscription_required', feature }` | `src/modules/billing/requires-feature.ts` |
| `GET /me/entitlements`, `POST /admin/entitlements/comp`, `DELETE /admin/entitlements/comp/:userId/:feature` | `src/modules/billing/billing.controller.ts` |
| Creator codes, store links, reports | `src/modules/referrals/` |
| e2e tests | `test/billing.e2e-spec.ts`, `test/referrals.e2e-spec.ts` |

Rules:
- Flag off (plans not on sale yet) → only admins (`source: 'staff'`) and people given free access (`comp`) can use Coach or start an organisation. Everyone else gets `active: false, comingSoon: true` and the app shows "This plan is coming soon"; the API answers 402 with `comingSoon: true`. Organisations that already exist keep working (the owner's plan is only checked once the flag is on). Changed 2026-11-26.
- Flag on → needs an `Entitlement` row with `expiresAt` null or in the future. `ADMIN` role always passes (`source: 'staff'`).
- One row per `(userId, feature, source)`, so a store subscription and a comp grant can coexist.

Gated routes (paying side only):
- **coach**: `POST /coach/attestations/invite`, `GET /coach/clients`, `GET /coach/clients/:clientId/activities`, `POST /coach/competition-results`. The athlete side is free.
- **organisations**: `POST /organisations` (needs the caller's plan). Organiser tools (invite members, challenge templates, launch, roster) need the **owner's** plan, so co-organisers use the owner's. Retiring a template stays possible after a lapse. Members (view, accept, leave, totals) are free.
- **Challenges are not gated**: they come with the download.

Comp grant example (admin token):

```http
POST /api/v1/admin/entitlements/comp
{ "userId": "<uuid>", "features": ["coach", "organisations"], "expiresAt": "2027-03-01T00:00:00Z", "note": "beta tester" }
```

### Mobile (`apps/mobile`)

| Piece | Where |
|---|---|
| `Entitlements`, `FeatureAccess`, `PaidFeature` types | `src/api/types.ts` |
| `useEntitlements()` (query key `['entitlements']`) | `src/api/hooks.ts` |
| `useFeatureAccess`, `<PaidGate>`, `<Paywall>`, `PAID_FEATURES` copy | `src/components/billing/PaidGate.tsx` |
| Plans screen (what the app includes, both plans, the user's status, "Subscribe · coming soon"); prices in `PLAN_PRICE` (null = "price announced soon") | `app/(app)/plans.tsx`, `PlanCard` in `PaidGate.tsx`; linked from Settings, Coaching, Organisations and the paywall |
| Wrapped screens | `organisations/new.tsx`, `coaching/invite.tsx`, `coaching/[clientId].tsx`, `coaching/result.tsx` |
| Creator code at sign-up / in Settings; "Joined with" badge on profiles | `(auth)/sign-up.tsx`, `components/game/CreatorCodeCard.tsx`, `components/game/ProfileView.tsx` |
| Staff Creators screen | `staff/creators.tsx` |

`useFeatureAccess` returns `true` while loading or on error: the API is the enforcer. The paywall and the Plans screen say "Subscriptions open soon" (no buy button yet). When the store products exist, replace the disabled button in `PlanCard` with the purchase flow and the store's localised price.

## What's left

### 1. Store setup
- [ ] App Store Connect and Play Console: set the app's price to **€1.99** (paid app). On Google Play, an app published free can never become paid: decide before the first public release.
- [ ] Subscription group with monthly auto-renewing products, e.g. `ascensis.coach.monthly`, `ascensis.organisations.monthly`; matching Play subscriptions and base plans. Decide prices (and whether a yearly plan or free trial exists).
- [ ] Set `APP_STORE_ID` and `APP_STORE_PROVIDER_TOKEN` on the API (Render dashboard) so creator links open the App Store with the campaign tag.

### 2. RevenueCat
- [ ] Create the project, add the iOS and Android apps, link store credentials.
- [ ] Entitlements in RevenueCat named exactly `coach` and `organisations`, mapped to the products.
- [ ] Use the API user id as the RevenueCat **App User ID** (`Purchases.logIn(user.id)` after sign-in, `logOut()` on sign-out), so webhooks map straight to `Entitlement.userId`.

### 3. API: webhook
- [ ] `REVENUECAT_WEBHOOK_SECRET` in `src/config/env.ts`; required in production once `BILLING_ENFORCED` is on.
- [ ] `@Public() POST /billing/revenuecat/webhook`: check the `Authorization` header, then for `INITIAL_PURCHASE`, `RENEWAL`, `PRODUCT_CHANGE`, `UNCANCELLATION`, `EXPIRATION`, `CANCELLATION`, `BILLING_ISSUE` upsert `Entitlement { userId: app_user_id, feature, source: 'store', expiresAt, reference }`. Cancellation keeps access until `expiresAt`; expiration and refunds set `expiresAt` to now.
- [ ] Map product id → feature. Idempotent (event id, or upsert by `(userId, feature, 'store')`).
- [ ] On a user's first store purchase call `markReferral(tx, userId, 'firstPaidAt')` (`src/modules/referrals/codes.ts`), so the creator's "paid at least once" counts it.
- [ ] Store each payment (price, proceeds, refunds) in a `Purchase` table linked to the **Referral** as well as the user, so creator revenue survives account deletion. An iOS subscription keeps renewing after the account is deleted until it is cancelled in the App Store; match those webhooks by a stored RevenueCat id.
- [ ] e2e test with a sample webhook payload.

### 4. Mobile: purchase flow (subscriptions)
- [ ] `pnpm add react-native-purchases`. Native module → **needs a new EAS build**; load it conditionally so older binaries don't crash.
- [ ] Replace "Subscriptions open soon" in `Paywall` with the offering's price and a Subscribe button; on success invalidate `['entitlements']` (the webhook can lag a few seconds).
- [ ] "Restore purchases" button (required by Apple).
- [ ] Settings: a "Subscription" row with active plans, renewal date and a link to manage the subscription in the store.
- [ ] Route a 402 `subscription_required` from any request to the paywall.

### 5. Testing payments without charging anyone
- [ ] iOS: sandbox testers; TestFlight purchases are free and renew fast (monthly ≈ 5 minutes).
- [ ] Android: license testers and the internal testing track.
- [ ] Test with `BILLING_ENFORCED=true` on a staging or local API only.

### 6. Launch
- [ ] Comp grants for coaches and organisations who should keep free access (`POST /admin/entitlements/comp`), ideally with an `expiresAt`.
- [ ] App Store review: subscription terms, privacy policy and EULA links on the paywall.
- [ ] Set `BILLING_ENFORCED="true"` in `render.yaml` / the Render dashboard **only after subscriptions work in production**, or no coach or organisation can use their tools.
- [ ] Hosting: the Render free plan will not carry the 2027 goal of 100k users; move the API and database to paid plans before a big campaign.
